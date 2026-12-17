/*
 * HARU 데모 서버 (의존성 없음, Node 18+).
 * - 정적 파일(index.html, css, js, assets)을 그대로 서빙
 * - POST /api/chat : GCP 에이전트 'Haru'(Agent Designer → Agent Platform Runtime 배포본)에 질문을 보내 답을 받음.
 *   답변 내용 규칙(안전·말투·판정 기준 등)은 에이전트 지침과 지식 파일에만 둔다. 서버에는 출력 형식 안내만 있다.
 *   옛 자체 프롬프트 원문: prompts/legacy-system-prompt.txt
 *
 * 환경변수
 *   HARU_AGENT_ENGINE  (필수) 배포된 에이전트 리소스 이름
 *                      projects/PROJECT/locations/LOCATION/reasoningEngines/ID (로컬에서 비우면 /api/chat 을 배포된 Cloud Run 으로 넘김)
 *   PORT               (Cloud Run 이 자동 지정, 로컬 기본 8080)
 * 인증: Cloud Run 서비스 계정(ADC, 메타데이터 서버 토큰). 키 파일·API 키 없음.
 *      로컬에서는 HARU_ACCESS_TOKEN 이 있으면 그걸, 없으면 gcloud auth print-access-token 결과를 쓴다.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { parseReply, looksLikeReplyJson } = require('./js/reply-repair.js');

const ROOT = __dirname;

const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.HARU_HOST || (process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1');
const AGENT_ENGINE = (process.env.HARU_AGENT_ENGINE || '').trim();
// 로컬에서 HARU_AGENT_ENGINE 을 안 넣으면 /api/chat 을 배포된 Cloud Run 서버로 그대로 넘긴다.
// (로컬 gcloud 계정 토큰으로 에이전트를 직접 부르면 에이전트가 지식 파일을 못 읽어 401 이 남)
const CHAT_UPSTREAM = process.env.K_SERVICE || AGENT_ENGINE ? '' : (process.env.HARU_CHAT_UPSTREAM || 'https://haru-chatbot-112217150599.asia-northeast3.run.app').replace(/\/$/, '');
const AGENT_LOCATION = (AGENT_ENGINE.match(/\/locations\/([^/]+)\//) || [])[1] || '';
const TIMEOUT_MS = 90000;

const PUBLIC = new Set(['index.html', 'css', 'js', 'assets']); // 이 밖의 파일(.env.txt, server.js 등)은 서빙 안 함
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };

/* ---------- 간단한 요청 제한 (IP당 분당 20회) ---------- */
const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter((t) => now - t < 60000);
  arr.push(now); hits.set(ip, arr);
  if (hits.size > 5000) hits.clear();
  return arr.length > 20;
}

/* ---------- 게이지 표시 (화면용 후처리) ----------
 * 에이전트가 gauge 를 줘도, 이번 질문이 특정 검진 항목·수치를 직접 물을 때만 화면에 남긴다. */
const bigrams = (t) => { const s = String(t).replace(/[^가-힣a-zA-Z0-9]/g, ''); const g = new Set(); for (let i = 0; i < s.length - 1; i++) g.add(s.slice(i, i + 2).toLowerCase()); return g; };
const METRIC_WORDS = /(혈압|혈당|당뇨|당화|헤모글로빈|콜레스테롤|ldl|hdl|중성지방|지질|간수치|간기능|감마|지티피|ggt|ast|alt|bmi|체질량|허리둘레|비만|혈색소|빈혈|크레아티닌|사구체|egfr|단백뇨|요단백|신장|콩팥|수치|몇\s*(이|점)|mmhg|mg\/dl)/i;
function keepGauge(message, gauge) {
  if (!gauge || typeof gauge !== 'object') return false;
  const m = String(message || '');
  if (METRIC_WORDS.test(m)) return true;
  const lb = bigrams(gauge.label || ''); let hit = 0;
  for (const g of bigrams(m)) if (lb.has(g)) hit++;
  return hit >= 2;
}

/* ---------- 에이전트에 보낼 메시지 ----------
 * 서버가 넣는 건 구획(검진 기록 / 이전 대화 / 사용자 질문)과 '이 JSON 형식으로 답해 달라'는 출력 형식 안내뿐. */
const OUTPUT_FORMAT = `[응답 형식]
아래 JSON 객체 하나로만 답해 주세요. 다른 글이나 코드블록 표시는 넣지 마세요.
{"title": "한 줄 요약", "text": "본문 (줄바꿈은 \\n, 목록은 '- '로 시작)", "gauge": null 또는 {"label": "", "value": 0, "unit": "", "min": 0, "max": 0, "segments": [{"label": "", "from": 0, "to": 0, "color": "normal|warn|danger"}]}, "source": "출처 문구 또는 null", "action": null 또는 {"title": "오늘부터 해볼 행동 한 줄", "text": "어떻게 하면 되는지 한두 문장", "clinic": "상담 받아 볼 수 있는 진료과 또는 null"}, "followUps": ["이어서 물어볼 짧은 질문"]}
- action 은 화면에서 '오늘부터 해볼 행동' 카드로 따로 보여요. 행동을 안내할 땐 action 에 넣고 text 에는 같은 내용을 되풀이하지 마세요. 안내할 행동이 없으면 null.`;

function checkupDateLabel(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{1,2})/);
  return m ? `${m[1]}년 ${Number(m[2])}월` : undefined;
}

function buildAgentMessage(req) {
  const message = String(req.message || '').slice(0, 2000);
  const history = (Array.isArray(req.history) ? req.history : []).slice(-20)
    .filter((h) => h && typeof h.text === 'string' && h.text.trim())
    .map((h) => `${h.role === 'assistant' ? '루루' : '사용자'}: ${h.text.slice(0, 2000)}`);
  const ck = req.context && req.context.checkupData;
  const blocks = [];
  if (ck && typeof ck === 'object' && Array.isArray(ck.items) && ck.items.length) {
    const record = Object.assign({}, ck, { checkupDateLabel: checkupDateLabel(ck.date) });
    blocks.push('[검진 기록]\n```json\n' + JSON.stringify(record, null, 2) + '\n```');
  }
  if (history.length) blocks.push('[이전 대화]\n' + history.join('\n'));
  blocks.push('[사용자 질문]\n' + message);
  blocks.push(OUTPUT_FORMAT);
  return { message, text: blocks.join('\n\n') };
}

/* ---------- 인증 (ADC: Cloud Run 메타데이터 서버) ---------- */
let tokenCache = { value: '', exp: 0 };
async function accessToken() {
  if (process.env.HARU_ACCESS_TOKEN) return process.env.HARU_ACCESS_TOKEN;
  if (tokenCache.value && Date.now() < tokenCache.exp - 60000) return tokenCache.value;
  if (!process.env.K_SERVICE) {
    // 로컬: 맥에 로그인된 gcloud 계정의 토큰을 쓴다 (만료되면 터미널에서 gcloud auth login)
    const { execFileSync } = require('child_process');
    const os = require('os');
    const bins = [path.join(os.homedir(), 'google-cloud-sdk', 'bin', 'gcloud'), 'gcloud'];
    for (const bin of bins) {
      try {
        const t = execFileSync(bin, ['auth', 'print-access-token'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 15000 }).trim();
        if (t) { tokenCache = { value: t, exp: Date.now() + 50 * 60000 }; return t; }
      } catch { /* 다음 후보 */ }
    }
    throw new Error('로컬 gcloud 토큰을 못 받았어요. 터미널에서 gcloud auth login 을 해 주세요.');
  }
  const r = await fetch('http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token', {
    headers: { 'Metadata-Flavor': 'Google' }, signal: AbortSignal.timeout(5000)
  });
  if (!r.ok) throw new Error(`metadata token HTTP ${r.status}`);
  const j = await r.json();
  tokenCache = { value: j.access_token, exp: Date.now() + (j.expires_in || 300) * 1000 };
  return tokenCache.value;
}

/* ---------- 에이전트 호출 (429 는 잠시 기다렸다 최대 3번 재시도) ---------- */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function streamQuery(text, userId) {
  const url = `https://${AGENT_LOCATION}-aiplatform.googleapis.com/v1/${AGENT_ENGINE}:streamQuery?alt=sse`;
  const body = JSON.stringify({ class_method: 'async_stream_query', input: { user_id: userId, message: text } });
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await accessToken()}` },
      body, signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    if (res.status === 429 && attempt < 3) {
      const wait = (Number(res.headers.get('retry-after')) || 2 * 2 ** attempt) * 1000;
      console.warn(`[HARU] agent 429, ${wait}ms 후 재시도 (${attempt + 1}/3)`);
      await sleep(wait); continue;
    }
    const raw = await res.text();
    if (!res.ok) throw new Error(`agent HTTP ${res.status}: ${raw.slice(0, 300)}`);
    return raw;
  }
}

// SSE("data: {...}") 또는 줄 단위 JSON 이벤트에서 에이전트의 마지막 텍스트 답을 꺼낸다
function finalText(raw) {
  let last = '';
  for (let line of raw.split('\n')) {
    line = line.trim();
    if (line.startsWith('data:')) line = line.slice(5).trim();
    if (!line.startsWith('{')) continue;
    let ev; try { ev = JSON.parse(line); } catch { continue; }
    if (ev.errorCode || ev.error_code) throw new Error(`agent event error: ${ev.errorMessage || ev.error_message || ev.errorCode || ev.error_code}`);
    if (ev.partial) continue;
    const parts = (ev.content && ev.content.parts) || [];
    const t = parts.map((p) => (p && typeof p.text === 'string' && !p.thought ? p.text : '')).join('');
    if (t.trim()) last = t;
  }
  return last;
}

function cleanSource(v) {
  return v ? String(v).replace(/^\s*출처\s*[:：]\s*/, '') : undefined;
}

// '오늘부터 해볼 행동' 카드: { title, text, clinic } 만 남긴다 (없거나 비면 null)
function cleanAction(a) {
  if (!a) return null;
  if (typeof a === 'string') a = { title: a };
  if (typeof a !== 'object') return null;
  const str = (v, n) => (typeof v === 'string' && v.trim() && !/^null$/i.test(v.trim()) ? v.trim().slice(0, n) : undefined);
  const title = str(a.title, 80), text = str(a.text || a.description, 300), clinic = str(a.clinic || a.department || a.place, 40);
  return title || text ? { title: title || text, text: title ? text : undefined, clinic } : null;
}

// 에이전트 답을 화면 형식 { title, text, gauge, source, action, followUps } 로 맞춘다
// 형식이 살짝 깨진 JSON(따옴표 누락 등)도 js/reply-repair.js 가 고쳐 읽는다.
function toReply(answer) {
  const j = parseReply(answer);
  if (j) {
    return { title: j.title || undefined, text: String(j.text || ''), gauge: j.gauge || null, source: cleanSource(j.source), action: cleanAction(j.action), followUps: Array.isArray(j.followUps) ? j.followUps : [] };
  }
  const lines = answer.trim().split('\n');
  return { title: lines[0].replace(/^#+\s*|\*\*/g, '').trim(), text: lines.slice(1).join('\n').trim(), gauge: null, action: null, followUps: [] };
}

// 배포된 서버(예전 버전)가 깨진 JSON 을 글로 넘겨준 응답을 다시 화면 형식으로 고친다 (로컬 중계용)
function repairUpstream(body, req) {
  let obj; try { obj = JSON.parse(body); } catch { return body; }
  if (!obj || typeof obj !== 'object' || obj.error) return body;
  const whole = [obj.title, obj.text].filter((v) => typeof v === 'string').join('\n');
  if (!looksLikeReplyJson(whole)) return body;
  const j = parseReply(whole);
  if (!j) return body;
  console.warn('[HARU] 깨진 답변 JSON 을 보정했어요');
  const gauge = keepGauge(req && req.message, j.gauge) ? j.gauge : null;
  return JSON.stringify({ title: j.title || undefined, text: String(j.text || ''), gauge, source: cleanSource(j.source), action: cleanAction(j.action), followUps: Array.isArray(j.followUps) ? j.followUps : [] });
}

async function askAgent(req) {
  const { message, text } = buildAgentMessage(req);
  if (!message.trim()) throw Object.assign(new Error('empty message'), { status: 400 });
  const userId = String(req.sessionId || 'demo').replace(/[^\w-]/g, '').slice(0, 64) || 'demo';
  // 에이전트 안에서 지식 파일을 읽다 일시적인 401(Invalid Credentials)이 나는 경우가 있어 2번까지 다시 묻는다
  let answer = '';
  for (let attempt = 0; ; attempt++) {
    try { answer = finalText(await streamQuery(text, userId)); break; }
    catch (e) {
      if (attempt < 2 && /agent event error: 401|Invalid Credentials|agent HTTP 5\d\d/.test(e.message)) {
        console.warn(`[HARU] 일시 오류로 재시도 (${attempt + 1}/2): ${e.message.slice(0, 120)}`);
        await sleep(1000 * (attempt + 1)); continue;
      }
      throw e;
    }
  }
  if (!answer) throw new Error('agent returned no text');
  const out = toReply(answer);
  if (!keepGauge(message, out.gauge)) out.gauge = null;
  return out;
}

/* ---------- 통합 화면용: 로그인 회원의 검진 기록 ----------
 * 요약카드와 같은 백엔드 세션(/api/auth/me)에서 기록을 받아, 검진 항목 전체를 에이전트에 넘긴다.
 * 유저 ID·성별·나이는 넣지 않는다. 로컬에서만 기본값(5001)을 쓰고, 배포에선 HARU_BACKEND_URL 이 있어야 켜진다. */
const BACKEND_URL = (process.env.HARU_BACKEND_URL || (process.env.K_SERVICE ? '' : 'http://127.0.0.1:5001')).replace(/\/$/, '');
const RECORD_FIELDS = [
  ['수축기 혈압', 'systolic', 'mmHg'], ['이완기 혈압', 'diastolic', 'mmHg'],
  ['공복혈당', 'fasting_blood_glucose', 'mg/dL'],
  ['총콜레스테롤', 'total_cholesterol', 'mg/dL'], ['HDL 콜레스테롤', 'hdl_cholesterol', 'mg/dL'],
  ['LDL 콜레스테롤', 'ldl_cholesterol', 'mg/dL'], ['중성지방', 'triglyceride', 'mg/dL'],
  ['체질량지수(BMI)', 'bmi', 'kg/m²'], ['허리둘레', 'waist', 'cm'],
  ['혈색소', 'hemoglobin', 'g/dL'], ['혈청 크레아티닌', 'serum_creatinine', 'mg/dL'],
  ['신사구체여과율(eGFR)', 'gfr', 'mL/min/1.73m²'],
  ['AST(SGOT)', 'ast', 'IU/L'], ['ALT(SGPT)', 'alt', 'IU/L'], ['감마지티피(γ-GTP)', 'gamma_gtp', 'IU/L']
];
function checkupFromRecord(record) {
  const ev = record.evaluations || {};
  const items = RECORD_FIELDS.filter(([, k]) => record[k] != null && record[k] !== '').map(([name, k, unit]) => ({ name, value: record[k], unit }));
  const evals = { 혈압: ev.bp_eval, 혈당: ev.glucose_eval, 이상지질: ev.lipid_eval };
  const judgements = Object.fromEntries(Object.entries(evals).filter(([, v]) => v));
  return Object.assign({ date: record.checkup_date, overallJudgement: ev.overall || '종합 판정 정보 없음', items },
    Object.keys(judgements).length ? { judgements } : {});
}
async function withMemberCheckup(req, body) {
  const r = await fetch(BACKEND_URL + '/api/auth/me', { headers: { cookie: req.headers.cookie || '' }, signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error(`auth HTTP ${r.status}`);
  const auth = await r.json();
  if (!auth.authenticated || !auth.user) throw Object.assign(new Error('login required'), { status: 401 });
  const hr = auth.health_record || {};
  const record = hr.is_empty_result || hr.is_empty ? null : hr.record;
  const useCheckup = Boolean(body.context && body.context.useCheckup && auth.user.ai_personalization_agreed && record);
  return {
    sessionId: typeof body.sessionId === 'string' ? body.sessionId.slice(0, 100) : '',
    message: body.message,
    history: Array.isArray(body.history) ? body.history.slice(-20) : [],
    context: Object.assign({ useCheckup }, useCheckup ? { checkupData: checkupFromRecord(record) } : {})
  };
}

function send(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}

function serveStatic(req, res) {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/' || p === '') p = '/index.html';
  const rel = path.normalize(p).replace(/^[/\\]+/, '');
  const top = rel.split(/[/\\]/)[0];
  const file = path.join(ROOT, rel);
  if (!PUBLIC.has(top) || !file.startsWith(ROOT + path.sep)) { res.writeHead(404); return res.end('Not found'); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': rel === 'index.html' || !process.env.K_SERVICE ? 'no-cache' : 'public, max-age=300' // 로컬은 고친 파일이 바로 보이게
    });
    res.end(buf);
  });
}

function readJson(req, limit = 20000) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) req.destroy(); else chunks.push(c); });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch (e) { reject(Object.assign(e, { status: 400 })); } });
    req.on('error', reject);
  });
}

http.createServer((req, res) => {
  if (req.url.startsWith('/api/chat')) {
    if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
    const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
    if (rateLimited(ip)) return send(res, 429, { error: 'too many requests' });
    const member = new URL(req.url, 'http://x').pathname === '/api/chat/member';
    if (member && !BACKEND_URL) return send(res, 404, { error: 'not found' });
    return readJson(req, 100000).then(async (body) => {
      // 통합 화면(/chat/)에서 온 질문: 브라우저가 보낸 검진 데이터는 버리고, 로그인 세션으로 백엔드에서 직접 받아 넣는다
      if (member) body = await withMemberCheckup(req, body);
      if (CHAT_UPSTREAM) {
        const r = await fetch(CHAT_UPSTREAM + '/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(TIMEOUT_MS + 10000) });
        res.writeHead(r.status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        const text = await r.text();
        return res.end(r.ok ? repairUpstream(text, body) : text);
      }
      if (!AGENT_ENGINE || !AGENT_LOCATION) return send(res, 502, { error: 'HARU_AGENT_ENGINE not set' });
      send(res, 200, await askAgent(body));
    }).catch((e) => {
      // 에이전트 실패 시 옛 프롬프트로 대신 답하지 않는다 → 화면은 '답변을 불러오지 못했어요'
      console.warn('[HARU] agent 실패:', e.message);
      send(res, e.status || 502, { error: e.status === 401 ? 'login required' : 'agent failed' });
    });
    return;
  }
  if (req.url === '/healthz') return send(res, 200, { ok: true });
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
  serveStatic(req, res);
}).listen(PORT, HOST, () => console.log(`HARU listening on ${HOST}:${PORT}${CHAT_UPSTREAM ? ` (챗봇 답변은 ${CHAT_UPSTREAM} 로 넘김)` : ""}`));
