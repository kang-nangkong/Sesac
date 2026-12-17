/*
 * HaruAgent — 챗봇 화면과 AI 에이전트 사이의 유일한 연결점.
 * 화면 코드는 HaruAgent.ask() 만 호출한다. GCP 에이전트가 배포되면
 * config.js 의 agentMode 를 'remote' 로 바꾸고 endpoint 를 채우면 된다.
 *
 * 요청  AgentRequest
 *   { sessionId: string,
 *     message: string,
 *     history: [{ role: 'user' | 'assistant', text: string }],
 *     context: { useCheckup: boolean, checkupDate?: string, userId?: string } }
 *   (remote 모드는 동의한 경우 context.checkupData 에 선택된 유저의 검진 데이터를 붙여 보냄)
 *
 * 응답  AgentReply  (화면이 그리는 형태. iOS 에서도 같은 JSON 을 쓰면 된다)
 *   { title?: string,                 // 굵은 한 줄 요약
 *     text: string,                   // 본문 (줄바꿈 \n, '- ' 로 시작하면 목록)
 *     gauge?: { label, value, unit,   // 수치 게이지 카드 (선택)
 *               min, max,
 *               segments: [{ label, from, to, color: 'normal'|'warn'|'danger' }] },
 *     source?: string,                // 출처
 *     followUps?: string[] }          // 후속 질문 칩
 *
 * 실패하면 Promise 를 reject 한다 → 화면은 '답변을 불러오지 못했어요'(S-04-08)를 보여준다.
 */
(function () {
  const cfg = window.HARU_CONFIG;

  /* ---------- 목업 ---------- */
  const SRC = '국민건강보험공단·국가건강검진';
  const glucoseGauge = (v) => ({
    label: '공복혈당', value: v, unit: 'mg/dL', min: 70, max: 150,
    segments: [
      { label: '정상', from: 70, to: 100, color: 'normal' },
      { label: '경계', from: 100, to: 126, color: 'warn' },
      { label: '주의', from: 126, to: 150, color: 'danger' }
    ]
  });

  // 동의한 경우 선택된 목업 유저의 검진 항목 찾기
  function myItem(ctx, re) {
    const u = ctx && ctx.useCheckup && cfg.user && cfg.user.checkupData;
    return u ? u.items.find((i) => re.test(i.name)) : null;
  }
  const bpGauge = (v) => ({
    label: '수축기 혈압', value: v, unit: 'mmHg', min: 90, max: 170,
    segments: [
      { label: '정상', from: 90, to: 120, color: 'normal' },
      { label: '경계', from: 120, to: 140, color: 'warn' },
      { label: '주의', from: 140, to: 170, color: 'danger' }
    ]
  });

  const MOCKS = [
    {
      match: /(요약|내 결과|검진 결과|어때)/,
      reply: (msg, ctx) => {
        const u = ctx.useCheckup && cfg.user && cfg.user.checkupData;
        if (cfg.user && !cfg.user.hasCheckup) return { title: '연결된 검진 결과가 없어요.', text: '검진 결과가 연결되면 내 결과에 맞춰 설명해 드려요.\n지금은 일반 건강정보로 답해 드릴게요.', followUps: cfg.suggestions };
        if (!u) return { title: '검진 결과를 불러오지 않았어요.', text: '검진 결과 활용에 동의하면 내 결과에 맞춰 설명해 드려요.\n메뉴의 ‘검진결과 활용 동의 설정’에서 바꿀 수 있어요.' };
        const flagged = u.items.filter((i) => i.status !== '정상A');
        return {
          title: flagged.length ? `확인이 필요한 항목이 ${flagged.length}개 있어요.` : '모든 항목이 정상 범위에요.',
          text: `${fmtDate(u.date)} 검진 기준이에요.` + (flagged.length ? '\n' + flagged.map((i) => `- ${i.name} ${i.value}${i.unit} (${i.status})`).join('\n') : '\n지금 생활습관을 그대로 유지해 보세요.'),
          source: SRC,
          followUps: flagged.length ? ['생활습관 관리법', '진료 때 물어볼 질문 정리'] : ['다음 검진은 언제 받아요?']
        };
      }
    },
    {
      match: /(혈당|당뇨)/,
      reply: (msg, ctx) => {
        const mine = myItem(ctx, /혈당/);
        const typed = Number((msg.match(/\d{2,3}/) || [])[0]);
        const v = typed || (mine && mine.value) || 105;
        const band = v < 100 ? ['정상', '정상(100 미만)'] : v < 126 ? ['당뇨병 전단계', '당뇨병 전단계(100~125)'] : ['당뇨병 확인 필요', '당뇨병 확인이 필요한 범위(126 이상)'];
        return {
          title: band[0] === '정상' ? '정상 범위에요.' : band[0] + ' 범위에요.',
          text: (mine && !typed ? `${fmtDate(ctx.checkupDate)} 검진 기준, ` : '') + `공복혈당 ${v}mg/dL는\n${band[1]}에 해당해요.`,
          gauge: glucoseGauge(v), source: SRC,
          action: v < 100 ? undefined : { title: '단 음료 대신 물 마시기', text: '오늘은 단 음료 대신 물을 마시고,\n식후 10분 걷기를 기록해 보세요', clinic: v < 126 ? '가정의학과' : '내분비내과' },
          followUps: ['생활습관 관리법', '재검사가 필요할까요?']
        };
      }
    },
    {
      match: /(생활\s*습관|관리법)/,
      reply: () => ({
        title: '이렇게 시작해 보세요.',
        text: '- 식후 10~15분 가볍게 걷기\n- 흰쌀·단 음료 대신 잡곡과 물\n오늘은 둘 중 하나만 골라 실천해도 충분해요.',
        source: SRC, followUps: ['식단 예시 알려줘', '운동은 얼마나 해야 해요?']
      })
    },
    {
      match: /재검사/,
      reply: () => ({
        title: '확인 검사를 권해요.',
        text: '공복혈당이 경계 범위라면 당화혈색소(HbA1c) 검사로 최근 2~3개월 평균을 확인해 보는 게 좋아요.\n정확한 판단은 의료진과 상담해 주세요.',
        followUps: ['진료 때 물어볼 질문 정리']
      })
    },
    {
      match: /혈압/,
      reply: (msg, ctx) => {
        const sys = myItem(ctx, /수축기/), dia = myItem(ctx, /이완기/);
        const tips = '- 국·찌개 국물 줄이기 (나트륨 줄이기)\n- 하루 30분 빠르게 걷기';
        if (!sys) return { title: '생활 속에서 낮출 수 있어요.', text: tips + '\n- 잠들기 전 스마트폰 줄이고 충분히 자기', source: '대한고혈압학회 진료지침', followUps: ['정상 혈압 기준은?'] };
        const band = sys.value < 120 ? '정상' : sys.value < 140 ? '고혈압 전단계' : '고혈압 확인이 필요한';
        return {
          title: `${band} 범위에요.`,
          text: `${fmtDate(ctx.checkupDate)} 검진 혈압은 ${sys.value}/${dia ? dia.value : '-'}mmHg예요.\n` + tips,
          gauge: bpGauge(sys.value), source: '대한고혈압학회 진료지침',
          action: sys.value < 120 ? undefined : { title: '국물, 젓갈, 장아찌 줄이기', text: '국물, 젓갈, 장아찌를 먹는 양을 줄이고,\n걷기 시간을 기록해 보세요', clinic: '가정의학과' },
          followUps: ['정상 혈압 기준은?', '진료 때 물어볼 질문 정리']
        };
      }
    },
    {
      match: /(질문|진료)/,
      reply: () => ({
        title: '진료 때 이렇게 물어보세요.',
        text: '- 제 수치는 약이 필요한 단계인가요?\n- 추가로 받아볼 검사가 있을까요?\n- 다음 검사는 언제 하면 좋을까요?'
      })
    }
  ];
  const FALLBACK = () => ({
    text: '좋은 질문이에요. 지금은 목업 응답이라 자세히 답하기 어려워요.\nGCP 에이전트가 연결되면 이 자리에 실제 답변이 표시돼요.',
    followUps: cfg.suggestions
  });

  let failNext = false;
  function mockAsk(req) {
    const delay = 1200 + Math.random() * 900;
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        if (failNext) { failNext = false; return reject(new Error('mock failure')); }
        const hit = MOCKS.find((m) => m.match.test(req.message));
        resolve((hit ? hit.reply : FALLBACK)(req.message, req.context));
      }, delay);
    });
  }

  /* ---------- Gemini 직통 실제 AI 에이전트 ---------- */
  function buildSystemInstruction(ctx) {
    let checkupContext = '사용자가 검진 결과 활용에 동의하지 않았습니다. 일반 건강정보와 수치 기준만 안내하세요.';
    if (ctx && ctx.useCheckup && cfg.user && cfg.user.checkupData) {
      const u = cfg.user.checkupData;
      const itemsStr = u.items.map(i => `- ${i.name}: ${i.value} ${i.unit} (${i.status})`).join('\n');
      checkupContext = `[불러온 최신 검진 결과 - 검진일: ${u.date}, 수검자: ${u.sex} ${u.age}세, 종합판정: ${u.overallJudgement}]\n${itemsStr}\n질문과 관련된 항목이 있으면 해당 검진일(${u.date})과 수치를 직접 언급하며 맞춤 안내하세요.`;
    }

    return `너는 건강검진 결과 확인 플랫폼 '하루(HARU)'의 AI 안내 챗봇 '루루'다.
불러온 건강검진 결과를 쉬운 말로 설명하고, 바로 해볼 수 있는 생활 행동과 진료 받을 곳을 안내한다.
너는 의사나 약사가 아니다. 질환을 진단하거나, 약을 처방하거나, 발병 확률을 말하지 않는다. 성격은 차분하고 쉽게 말하는 도우미다.

${checkupContext}

[안전 규칙 - 최우선 순위]
1. 위험 증상(가슴통증, 호흡곤란, 한쪽 마비, 말이 어눌해짐, 갑작스런 시력 저하, 의식 흐려짐) 언급 시 -> 즉시 "지금 바로 119에 연락하거나 가까운 응급실로 가세요."를 가장 먼저 말한다.
2. 혈압 180/110 이상 반복 시 -> 즉시 의료기관 연락 안내.
3. 저혈당 증상(식은땀, 떨림, 어지러움) 언급 시 -> 의식이 또렷할 때만 당 섭취 안내, 흐리면 119 연락.
4. 자해/위기 징후 -> 109(자살예방상담전화) 안내.

[답변 원칙]
- 질환을 단정하지 않는다. "당뇨병이에요" 대신 "당뇨병인지 확인이 필요한 범위예요. 병원에서 다시 검사해 보세요."처럼 말한다.
- 약을 임의로 줄이거나 끊으라고 하지 않는다.
- 해요체로 쓰고, 호칭(고객님 등)이나 이모지는 쓰지 않는다.
- 출처 줄을 빼고 3~4문장 이내로 핵심만 명확하게 답한다.
- 생활 습관은 바로 해볼 수 있는 크기로 1~2가지 안내한다 (예: "점심 후 10분 걷기부터 시작해 보세요.")

[출력 형식 - 반드시 유효한 JSON 객체로만 응답]
{
  "title": "굵은 한 줄 요약 (예: 당뇨병 전단계 범위에요.)",
  "text": "본문 설명 (해요체 3~4문장 이내. 항목 나열 시 '-' 글머리 기호 사용 가능)",
  "gauge": {
    "label": "지표 이름 (예: 공복혈당 또는 혈압)",
    "value": 118,
    "unit": "mg/dL",
    "min": 70,
    "max": 150,
    "segments": [
      {"label": "정상", "from": 70, "to": 100, "color": "normal"},
      {"label": "경계", "from": 100, "to": 126, "color": "warn"},
      {"label": "주의", "from": 126, "to": 150, "color": "danger"}
    ]
  },
  "source": "국민건강보험공단·국가건강검진",
  "followUps": ["생활습관 관리법", "재검사가 필요할까요?"]
}
* 주의: 질문이나 결과에 구체적인 수치 지표(혈당, 혈압, 콜레스테롤, 중성지방, BMI, 간수치 등)가 있을 때만 gauge 객체를 넣고, 생활습관/일반 안내 등 수치가 없을 때는 gauge를 null로 설정하세요.
* gauge의 segments color는 'normal', 'warn', 'danger' 중 하나만 사용하세요.
* followUps는 사용자가 이어서 누르기 좋은 짧은 질문 2~3개를 배열로 제공하세요.`;
  }

  async function geminiAsk(req) {
    if (!cfg.geminiApiKey) throw new Error('geminiApiKey 가 설정되지 않았어요 (config.js)');
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), cfg.agentTimeoutMs || 25000);

    const contents = [];
    if (req.history && req.history.length > 0) {
      req.history.forEach(h => {
        contents.push({
          role: h.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: h.text }]
        });
      });
    }
    contents.push({
      role: 'user',
      parts: [{ text: req.message }]
    });

    const candidateModels = [
      cfg.geminiModel || 'gemini-flash-lite-latest',
      'gemini-flash-lite-latest',
      'gemini-flash-latest'
    ];
    // 중복 제거
    const modelsToTry = [...new Set(candidateModels)];

    let lastError = null;

    try {
      for (const model of modelsToTry) {
        try {
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${cfg.geminiApiKey}`;
          const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents,
              systemInstruction: {
                parts: [{ text: buildSystemInstruction(req.context) }]
              },
              generationConfig: {
                responseMimeType: 'application/json',
                temperature: 0.2
              }
            }),
            signal: ctrl.signal
          });

          if (!res.ok) {
            const errJson = await res.json().catch(() => ({}));
            throw new Error(errJson.error?.message || `HTTP ${res.status}`);
          }

          const data = await res.json();
          const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
          if (!rawText) throw new Error('응답이 비어 있습니다.');

          // Markdown 코드 블록 제거 후 파싱
          const cleanJson = rawText.trim().replace(/^```json\s*/i, '').replace(/\s*```$/i, '');
          const parsed = JSON.parse(cleanJson);
          return normalize(parsed);
        } catch (err) {
          lastError = err;
          console.warn(`[HARU] ${model} 호출 실패, 다음 모델로 재시도합니다:`, err.message);
        }
      }
      throw lastError || new Error('Gemini API 호출에 실패했습니다.');
    } finally {
      clearTimeout(t);
    }
  }

  /* ---------- GCP 에이전트 ---------- */
  async function remoteAsk(req) {
    if (!cfg.agentEndpoint) throw new Error('agentEndpoint 가 비어 있어요 (config.js)');
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), cfg.agentTimeoutMs);
    try {
      const res = await fetch(cfg.agentEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // TODO: 인증 방식 확정 후 헤더 추가 (예: Firebase ID 토큰 → Authorization: Bearer ...)
        // 검진 활용 동의 시에만 검진 데이터를 함께 보냄 (서버가 프롬프트를 만든다)
        body: JSON.stringify(Object.assign({}, req, {
          context: Object.assign({}, req.context,
            !cfg.integratedMode && req.context && req.context.useCheckup && cfg.user ? { checkupData: cfg.user.checkupData } : {})
        })),
        signal: ctrl.signal
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return normalize(await res.json());
    } finally { clearTimeout(t); }
  }

  // 에이전트 응답 형식이 정해지면 여기서 AgentReply 로 맞춘다.
  function sanitizeGauge(g) {
    if (!g || typeof g !== 'object') return undefined;
    const v = Number(g.value);
    if (isNaN(v)) return undefined;

    let min = typeof g.min === 'number' ? g.min : 0;
    let max = typeof g.max === 'number' ? g.max : 100;
    if (max <= min) { min = 0; max = Math.max(100, v * 1.3); }

    let segs = Array.isArray(g.segments) ? g.segments : [];
    if (!segs.length) {
      const span = max - min;
      segs = [
        { label: '정상', from: min, to: min + span * 0.5, color: 'normal' },
        { label: '경계', from: min + span * 0.5, to: min + span * 0.8, color: 'warn' },
        { label: '주의', from: min + span * 0.8, to: max, color: 'danger' }
      ];
    } else {
      segs = segs.map(s => ({
        label: s.label || '',
        from: typeof s.from === 'number' ? s.from : min,
        to: typeof s.to === 'number' ? s.to : max,
        color: ['normal', 'warn', 'danger'].includes(s.color) ? s.color : 'normal'
      }));
    }

    return {
      label: g.label || '검진 수치',
      value: v,
      unit: g.unit || '',
      min,
      max,
      segments: segs
    };
  }

  // '오늘부터 해볼 행동' 카드: { title, text, clinic } (없으면 undefined → 카드 안 그림)
  function sanitizeAction(a) {
    if (!a) return undefined;
    if (typeof a === 'string') a = { title: a };
    if (typeof a !== 'object') return undefined;
    const str = (v) => (typeof v === 'string' && v.trim() && !/^null$/i.test(v.trim()) ? v.trim() : undefined);
    const title = str(a.title), text = str(a.text || a.description), clinic = str(a.clinic || a.department || a.place);
    return title || text ? { title: title || text, text: title ? text : undefined, clinic } : undefined;
  }

  // 서버가 깨진 답변 JSON 을 못 읽고 원문을 글로 넘긴 경우, 여기서 한 번 더 고쳐 읽는다 (js/reply-repair.js)
  function repairRaw(raw) {
    const R = window.HaruReplyRepair;
    if (!R) return raw;
    const whole = typeof raw === 'string' ? raw : [raw.title, raw.text].filter(v => typeof v === 'string').join('\n');
    if (!R.looksLikeReplyJson(whole)) return raw;
    const j = R.parseReply(whole);
    if (!j) return raw;
    return Object.assign({}, j, { source: j.source ? String(j.source).replace(/^\s*출처\s*[:：]\s*/, '') : undefined });
  }

  function normalize(raw) {
    raw = repairRaw(raw);
    if (typeof raw === 'string') return { text: raw };
    return {
      title: raw.title,
      text: raw.text || raw.answer || raw.output || '',
      gauge: sanitizeGauge(raw.gauge),
      source: raw.source,
      action: sanitizeAction(raw.action),
      followUps: raw.followUps || raw.follow_ups || []
    };
  }

  function fmtDate(iso) {
    if (!iso) return '최근';
    const [, m, d] = iso.split('-').map(Number);
    return `${m}/${d}`;
  }

  window.HaruAgent = {
    ask: (req) => {
      // 데모 '다음 답변 실패시키기': 어떤 모드든 한 번 실패시킨다
      if (failNext) { failNext = false; return new Promise((_, reject) => setTimeout(() => reject(new Error('demo failure')), 900)); }
      if (cfg.agentMode === 'gemini') return geminiAsk(req);
      if (cfg.agentMode === 'remote') return remoteAsk(req);
      return mockAsk(req);
    },
    _setFailNext: (v) => { failNext = !!v; }   // 데모용
  };
})();
