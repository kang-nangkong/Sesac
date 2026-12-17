/* 말풍선·카드 같은 화면 조각을 만드는 함수들. 에이전트 텍스트는 항상 textContent 로 넣는다. */
(function () {
  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  const ICON_CHEV = '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>';
  const COLORS = { normal: 'var(--green)', warn: 'var(--warn)', danger: 'var(--danger)' };

  function suggestion(text) {
    const b = el('button', 'suggest-item');
    b.type = 'button';
    b.dataset.ask = text;
    b.append(el('span', 'q', 'Q'), el('span', '', text));
    b.insertAdjacentHTML('beforeend', ICON_CHEV);
    return b;
  }

  function dateChip(d) {
    const h = d.getHours(), m = String(d.getMinutes()).padStart(2, '0');
    const ap = h < 12 ? '오전' : '오후';
    return el('div', 'date-chip', `오늘 ${ap} ${h % 12 || 12}:${m}`);
  }

  function userMsg(text) { return el('div', 'msg-user', text); }

  function botShell() {
    const row = el('div', 'msg-bot');
    const av = el('div', 'avatar');
    av.innerHTML = '<img src="assets/ruru.svg" alt="AI 루루">';
    const col = el('div', 'bot-col');
    row.append(av, col);
    return { row, col };
  }

  function loading() {
    const { row, col } = botShell();
    const b = el('div', 'bot-bubble loading');
    b.setAttribute('aria-label', '답변 작성 중');
    b.append(el('div', 'label', '답변 작성 중'), el('s'), el('s'), el('s'));
    col.append(b);
    return row;
  }

  function richText(text) {
    const frag = document.createDocumentFragment();
    let list = null;
    String(text || '').split('\n').forEach((line) => {
      if (/^\s*[-•]\s+/.test(line)) {
        if (!list) { list = el('ul'); frag.append(list); }
        list.append(el('li', '', line.replace(/^\s*[-•]\s+/, '')));
      } else {
        list = null;
        if (line.trim()) frag.append(el('p', '', line));
      }
    });
    return frag;
  }

  function gauge(g) {
    const box = el('div', 'gauge');
    const head = el('div', 'gauge-head');
    const val = el('strong', '', String(g.value));
    val.append(el('small', '', g.unit || ''));
    head.append(el('b', '', g.label), val);

    const span = g.max - g.min;
    const pct = (v) => Math.max(0, Math.min(100, ((v - g.min) / span) * 100));
    const bar = el('div', 'gauge-bar');
    bar.setAttribute('role', 'img');
    bar.setAttribute('aria-label', `${g.label} ${g.value}${g.unit || ''}`);
    g.segments.forEach((s) => {
      const i = el('i');
      i.style.flex = String(s.to - s.from);
      i.style.background = COLORS[s.color] || s.color;
      bar.append(i);
    });
    const dot = el('em');
    dot.style.left = pct(g.value) + '%';
    bar.append(dot);

    const labels = el('div', 'gauge-labels');
    const marks = []; // { node, at: 0~100 }
    g.segments.forEach((s, idx) => {
      const mid = el('span', 'name', s.label);
      labels.append(mid); marks.push({ node: mid, at: pct((s.from + s.to) / 2) });
      if (idx > 0) {
        const t = el('span', 'tick', String(s.from));
        labels.append(t); marks.push({ node: t, at: pct(s.from) });
      }
    });
    box.append(head, bar, labels);
    // 실제 글자 폭을 재서 배치한다. 시안처럼 한 줄에 두되, 구간이 좁아 글자가 겹치면
    // 경계값은 막대 바로 아래 줄, 구간 이름은 그 아래 줄로 나눈다. 양 끝 글자는 카드 밖으로 안 나가게 맞춘다.
    const layout = () => {
      const W = labels.clientWidth; if (!W) return;
      const place = (list) => list.map((m) => {
        const w = m.node.offsetWidth;
        const x = Math.max(w / 2, Math.min(W - w / 2, (m.at / 100) * W));
        m.node.style.left = x + 'px';
        return { a: x - w / 2, b: x + w / 2 };
      });
      const overlaps = (boxes) => boxes.slice().sort((p, q) => p.a - q.a).some((r, i, arr) => i && r.a < arr[i - 1].b + 4);
      labels.classList.remove('two-rows');
      if (!overlaps(place(marks))) return;
      labels.classList.add('two-rows');
      // 두 줄로 나눈 뒤에도 같은 줄 안에서 붙어 있으면 옆으로 조금씩 밀어 간격을 만든다
      [marks.filter((m) => m.node.classList.contains('tick')), marks.filter((m) => !m.node.classList.contains('tick'))].forEach((row) => {
        const bs = place(row).map((b, i) => ({ ...b, m: row[i] })).sort((p, q) => p.a - q.a);
        for (let i = 1; i < bs.length; i++) { const d = bs[i - 1].b + 8 - bs[i].a; if (d > 0) { bs[i].a += d; bs[i].b += d; } }
        const over = bs.length ? bs[bs.length - 1].b - W : 0;
        if (over > 0) for (let i = bs.length - 1; i >= 0; i--) { const shift = i === bs.length - 1 ? over : Math.max(0, bs[i].b + 8 - bs[i + 1].a); bs[i].a -= shift; bs[i].b -= shift; }
        bs.forEach((b) => { b.m.node.style.left = (b.a + b.b) / 2 + 'px'; });
      });
    };
    if (window.ResizeObserver) new ResizeObserver(layout).observe(labels);
    else requestAnimationFrame(layout);
    return box;
  }

  // 답변 아래 따로 붙는 '오늘부터 해볼 행동' 카드 (시안 S-04-07)
  const ICON_CHECK = '<svg class="action-check" viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 12l3.8 3.8 7-7.2"/></svg>';
  function actionCard(a) {
    const card = el('section', 'action-card');
    card.setAttribute('aria-label', '오늘부터 해볼 행동');
    const head = el('div', 'action-head');
    head.innerHTML = '<img src="assets/icon-action.svg" alt="">';
    head.append(el('span', '', '오늘부터 해볼 행동'));
    const body = el('div', 'action-body');
    const item = el('div', 'action-item');
    item.insertAdjacentHTML('beforeend', ICON_CHECK);
    const txt = el('div', 'action-txt');
    txt.append(el('b', '', a.title));
    if (a.text) txt.append(el('p', '', a.text));
    item.append(txt);
    body.append(item);
    if (a.clinic) {
      const c = el('div', 'action-clinic');
      c.append(el('span', '', '상담 가능 병과'), el('b', '', a.clinic));
      body.append(c);
    }
    card.append(head, body);
    return card;
  }

  function answer(r) {
    const { row, col } = botShell();
    const b = el('div', 'bot-bubble');
    if (r.title) b.append(el('h4', '', r.title));
    b.append(richText(r.text));
    if (r.gauge) b.append(gauge(r.gauge));
    if (r.source) { const s = el('div', 'src', '출처 '); s.append(el('span', '', r.source)); b.append(s); }
    col.append(b);
    if (r.action && r.action.title) col.append(actionCard(r.action));
    if (r.followUps && r.followUps.length) {
      const chips = el('div', 'chips');
      r.followUps.forEach((q) => { const c = el('button', 'chip', q); c.type = 'button'; c.dataset.ask = q; chips.append(c); });
      col.append(chips);
    }
    return row;
  }

  function error(onRetry) {
    const { row, col } = botShell();
    const b = el('div', 'bot-bubble error');
    const h = el('div', 'err-head');
    h.append(el('i', '', '!'), el('span', '', '답변을 불러오지 못했어요'));
    const btn = el('button', 'btn-outline', '다시 시도하기');
    btn.type = 'button';
    btn.addEventListener('click', onRetry);
    b.append(h, btn);
    col.append(b);
    return row;
  }

  /* 데모 패널·추천 질문용: 정상A 가 아닌 항목 정리 */
  function short(name) { return name.replace(/\(.*?\)/g, '').replace('식전혈당', '공복혈당').trim(); }
  // 정상A 가 아닌 항목을 사람이 읽기 좋게 (수축기·이완기 혈압은 '혈압 134/86' 으로 합침)
  function flagged(items) {
    const out = [];
    const sys = items.find((i) => /수축기/.test(i.name)), dia = items.find((i) => /이완기/.test(i.name));
    items.forEach((i) => {
      if (!i.status || i.status === '정상A') return; // 판정값이 없는 항목(실제 연동 결과 일부)은 표시하지 않음
      if (i === dia && sys && sys.status !== '정상A') return;
      if (i === sys && dia) out.push({ label: '혈압', value: `${sys.value}/${dia.value}`, unit: i.unit, status: i.status });
      else out.push({ label: short(i.name), value: String(i.value), unit: i.unit, status: i.status });
    });
    return out;
  }
  window.HaruViews = { suggestion, dateChip, userMsg, loading, answer, error, short, flagged };
})();
