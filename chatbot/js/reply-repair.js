/*
 * HARU 답변 JSON 보정 (서버 server.js 와 브라우저 agent.js 가 함께 쓴다)
 *
 * 에이전트가 가끔 형식을 살짝 틀린 JSON 을 보낸다.
 *   예) {"label": "확인 필요", "from": 126, to: 150, color": "danger"}   ← 따옴표 빠짐
 * 그대로 JSON.parse 하면 실패해서 원문 JSON 이 말풍선에 통째로 보였다.
 * 여기서는 1) 그대로 읽기 → 2) 흔한 실수를 고쳐 읽기 → 3) 필드만 하나씩 뽑기 순서로 살린다.
 * 셋 다 실패하면 null (호출한 쪽이 원래대로 글로 처리).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.HaruReplyRepair = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  // 화면 응답 형식에 쓰이는 키만 고친다 (본문 글 속 단어를 잘못 건드리지 않게)
  const KEYS = ['title', 'text', 'gauge', 'label', 'value', 'unit', 'min', 'max', 'segments', 'from', 'to', 'color', 'source', 'followUps', 'refs'];
  const KEY_RE = new RegExp('([{,]\\s*)["“”]?(' + KEYS.join('|') + ')["“”]?\\s*:', 'g');

  function stripFence(s) {
    return String(s || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  }

  function objectPart(s) {
    const a = s.indexOf('{'), b = s.lastIndexOf('}');
    return a !== -1 && b > a ? s.slice(a, b + 1) : '';
  }

  function tryParse(s) {
    try { const j = JSON.parse(s); return j && typeof j === 'object' ? j : null; } catch (e) { return null; }
  }

  // 흔한 형식 실수 고치기: 키 따옴표 누락/한쪽만 있음, 끝 쉼표, 문자열 속 실제 줄바꿈
  function fixCommon(s) {
    return s
      .replace(KEY_RE, '$1"$2":')
      .replace(/,\s*([}\]])/g, '$1')
      .replace(/("(?:[^"\\]|\\.)*")/g, (m) => m.replace(/\n/g, '\\n').replace(/\r/g, '').replace(/\t/g, '\\t'));
  }

  function unescape(s) {
    try { return JSON.parse('"' + s + '"'); } catch (e) { return s.replace(/\\n/g, '\n').replace(/\\"/g, '"'); }
  }

  function pickString(s, key) {
    const m = s.match(new RegExp('"?' + key + '"?\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"'));
    return m ? unescape(m[1]) : undefined;
  }

  // key 뒤에 오는 { … } 또는 [ … ] 덩어리를 괄호 짝을 맞춰 잘라 온다
  function pickBlock(s, key, open, close) {
    const m = s.match(new RegExp('"?' + key + '"?\\s*:\\s*\\' + open));
    if (!m) return '';
    let i = m.index + m[0].length - 1, depth = 0, inStr = false;
    for (let k = i; k < s.length; k++) {
      const c = s[k];
      if (inStr) { if (c === '\\') k++; else if (c === '"') inStr = false; continue; }
      if (c === '"') inStr = true;
      else if (c === open) depth++;
      else if (c === close && --depth === 0) return s.slice(i, k + 1);
    }
    return '';
  }

  // 마지막 수단: 필드를 하나씩 뽑는다. 게이지가 끝내 안 읽히면 게이지만 뺀다.
  function pickFields(s) {
    const text = pickString(s, 'text');
    const title = pickString(s, 'title');
    if (!text && !title) return null;
    const g = pickBlock(s, 'gauge', '{', '}');
    const gauge = g ? (tryParse(g) || tryParse(fixCommon(g))) : null;
    const f = pickBlock(s, 'followUps', '[', ']');
    const followUps = f ? ((f.match(/"((?:[^"\\]|\\.)*)"/g) || []).map((x) => unescape(x.slice(1, -1)))) : [];
    const a = pickBlock(s, 'action', '{', '}');
    const action = a ? (tryParse(a) || tryParse(fixCommon(a))) : null;
    return { title, text: text || '', gauge, source: pickString(s, 'source') || null, action, followUps };
  }

  /** 답변 글에서 화면 형식 객체를 꺼낸다. 형식 JSON 이 아니면 null. */
  function parseReply(answer) {
    const s = stripFence(answer);
    const body = objectPart(s);
    if (!body) return null;
    const j = tryParse(body) || tryParse(fixCommon(body)) || pickFields(body);
    return j && (j.text || j.title) ? j : null;
  }

  /** 글이 화면 형식 JSON 처럼 보이는지 (서버가 파싱 실패해 원문을 넘겼을 때 알아보기용) */
  function looksLikeReplyJson(s) {
    return typeof s === 'string' && /"?(text|title)"?\s*:\s*"/.test(s) && s.indexOf('{') !== -1;
  }

  return { parseReply, looksLikeReplyJson };
});
