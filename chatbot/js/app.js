/* 화면 흐름과 상태. 안내(S-04-05-1) → 동의 시트(S-04-02, 검진정보 있을 때) → 대화(S-04-05~08) */
{
  const cfg = window.HARU_CONFIG;
  const V = window.HaruViews;
  const $ = (s) => document.querySelector(s);

  /* ---------- 저장 상태 (기기에만 저장) ---------- */
  const store = {
    load() { try { return JSON.parse(localStorage.getItem(cfg.storageKey)) || {}; } catch { return {}; } },
    save(s) { try { localStorage.setItem(cfg.storageKey, JSON.stringify(s)); } catch { /* 저장 불가 환경 */ } },
    clear() { try { localStorage.removeItem(cfg.storageKey); } catch {} }
  };
  let prefs = store.load();            // { introSeen, mockUserId, users: { U002: { consentDone, useCheckup } } }
  migrate();
  const USERS = window.HARU_MOCK_USERS || [];
  const session = { id: 'local-' + Date.now().toString(36), history: [], pending: false, started: false };

  const scr = { intro: $('#screen-intro'), chat: $('#screen-chat') };
  const thread = $('#thread'), scroller = $('#chat-scroll');
  const input = $('#msg'), sendBtn = $('.send'), form = $('#composer');
  const sheet = $('#consent'), consentBox = $('#consent-checkup'), consentGo = $('#consent-go');
  let introReturnsToChat = false, sheetMode = 'onboarding';

  /* ---------- GA4(GTM) 측정 ---------- */
  // 테스터 ID: 요약카드(/summary?tester=T01)가 localStorage에 저장한 값을 함께 보낸다.
  // 챗봇 주소에 ?tester=T01 이 붙어 있으면 그 값을 저장해서 쓴다.
  // 검진 수치·판정·질문 원문은 보내지 않는다.
  const TESTER_KEY = 'haru_tester_id';
  const TESTER_ID_REGEX = /^T\d{2,4}$/i;
  try {
    const t = new URLSearchParams(location.search).get('tester');
    if (t && TESTER_ID_REGEX.test(t.trim())) {
      localStorage.setItem(TESTER_KEY, t.trim().toUpperCase());
    }
  } catch { /* 저장 불가 환경 */ }
  let firstMessageTracked = false;
  function track(event, params = {}) {
    let testerId;
    try {
      const stored = localStorage.getItem(TESTER_KEY);
      testerId = (stored && TESTER_ID_REGEX.test(stored.trim())) ? stored.trim().toUpperCase() : undefined;
    } catch { /* 저장 불가 환경 */ }
    window.dataLayer = window.dataLayer || [];
    // dataLayer는 이전 값을 기억하므로, 이 이벤트에서 쓰지 않는 매개변수는 undefined로 비운다
    window.dataLayer.push({
      event,
      tester_id: testerId,
      indicator: undefined, section: undefined, entry_point: undefined,
      input_type: undefined, elapsed_ms: undefined, engaged_ms: undefined,
      ...params,
    });
  }

  // 예전 저장 형식(유저 구분 없는 동의 상태)은 기본 유저의 동의로 옮긴다
  function migrate() {
    if (!prefs.users) prefs.users = {};
    if ('consentDone' in prefs) {
      prefs.users[cfg.defaultMockUserId] = { consentDone: prefs.consentDone, useCheckup: prefs.useCheckup };
      delete prefs.consentDone; delete prefs.useCheckup;
    }
  }
  // 지금 선택된 유저의 동의 상태
  function up() { const id = cfg.user.userId; return prefs.users[id] || (prefs.users[id] = {}); }

  /* ---------- 테스트 유저 ---------- */
  function applyUser(id) {
    if (cfg.integratedMode && cfg.user) return;
    const u = USERS.find((x) => x.userId === id) || USERS.find((x) => x.userId === cfg.defaultMockUserId) || USERS[0];
    const c = u && u.checkup;
    cfg.user = {
      userId: u ? u.userId : 'guest',
      hasCheckup: !!c,
      latestCheckupDate: c ? c.date : null,
      checkupData: c ? Object.assign({ userId: u.userId, sex: u.sex, age: u.age }, c) : null
    };
    prefs.mockUserId = cfg.user.userId;
    const sel = $('#demo-user'); if (sel) sel.value = cfg.user.userId;
    renderDemoUserInfo(u);
  }
  // 데모 패널(앱 화면 밖)에만 유저 정보를 보여준다. 앱 화면에는 유저 ID·성별·나이를 노출하지 않음.
  function renderDemoUserInfo(u) {
    const box = $('#demo-user-info'); if (!box || !u) return;
    box.replaceChildren();
    const add = (t, cls) => { const p = document.createElement('p'); if (cls) p.className = cls; p.textContent = t; box.append(p); };
    add(`${u.sex ? `${u.sex} ${u.age}세 · ` : ''}${u.checkup ? u.checkup.overallJudgement : '검진정보 없음'}`, 'strong');
    if (!u.checkup) return add('검진 조회 0건 → 동의 시트 없이 일반 답변');
    add(`${u.checkup.date.replace(/-/g, '.')} 검진`);
    const f = V.flagged(u.checkup.items);
    add(f.length ? f.map((i) => `${i.label} ${i.value}${i.unit} (${i.status})`).join('\n') : '모든 항목 정상A', 'items');
  }
  function switchUser(id) {
    if (id === cfg.user.userId) return;
    applyUser(id); store.save(prefs);
    resetChat(); closeSheet(); introReturnsToChat = false;
    boot();
  }

  /* ---------- 화면 전환 ---------- */
  function show(name) {
    Object.entries(scr).forEach(([k, n]) => { n.hidden = k !== name; });
    if (name === 'intro') scr.intro.querySelector('.scroll-area').scrollTop = 0;
  }
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 2200);
  }
  function leave() {
    // iOS/앱 웹뷰에 붙일 때: window.HaruBridge.close() 를 앱이 주입하면 그걸 호출
    if (window.HaruBridge && typeof window.HaruBridge.close === 'function') return window.HaruBridge.close();
    if (cfg.integratedMode) { window.location.href = '/summary'; return; }
    toast('앱에서는 이전 화면으로 돌아가요');
  }

  function boot() {
    applyUser(prefs.mockUserId || cfg.defaultMockUserId);
    renderSuggestions();
    renderModeChip();
    input.placeholder = '궁금한 점을 입력해 주세요.';
    if (!prefs.introSeen) return show('intro');
    // 동의 전이면 안내 화면 위에 동의 시트 (시안 S-04-02: 시트 뒤는 'AI 루루 시작하기' 화면)
    if (cfg.user.hasCheckup && !up().consentDone) { show('intro'); return openSheet('onboarding'); }
    show('chat');
  }

  // 검진 결과 활용에 동의했으면 그 유저의 경계·의심 항목으로 추천 질문을 만든다
  function renderSuggestions() {
    let qs = cfg.suggestions;
    const c = cfg.user.checkupData;
    if (c && up().useCheckup) {
      const f = V.flagged(c.items);
      qs = f.length
        ? f.slice(0, 2).map((i) => `내 ${i.label} ${i.value}${i.unit}, 괜찮은 건가요?`)
        : ['내 검진 결과 요약해 줘', '지금 건강을 유지하려면 뭘 하면 좋아요?'];
    }
    $('#suggest-list').replaceChildren(...qs.map(V.suggestion));
  }
  function renderModeChip() {
    const chip = $('#mode-chip');
    if (!cfg.user.hasCheckup || !up().consentDone) chip.textContent = '';
    else if (up().useCheckup) chip.textContent = '검진결과를 바탕으로 답변해요';
    else chip.textContent = '일반 건강정보로 답변해요';
  }

  /* ---------- 동의 바텀시트 ---------- */
  function openSheet(mode) {
    sheetMode = mode;
    consentBox.checked = mode === 'settings' ? !!up().useCheckup : false;
    consentGo.textContent = mode === 'settings' ? '저장하기' : '동의하고 시작하기';
    $('.sheet-foot').hidden = mode === 'settings';
    syncConsentBtn();
    sheet.hidden = false;
    consentBox.focus({ preventScroll: true });
  }
  function closeSheet() { sheet.hidden = true; }
  // 첫 진입: [선택] 동의 없이는 시작할 수 없으니 미동의 시 버튼 비활성화, 문구는 항상 '동의하고 시작하기'
  function syncConsentBtn() {
    if (sheetMode === 'settings') { consentGo.disabled = false; consentGo.textContent = consentBox.checked ? '저장하기' : '동의 철회하기'; return; }
    consentGo.disabled = !consentBox.checked;
    consentGo.textContent = '동의하고 시작하기';
  }
  consentBox.addEventListener('change', syncConsentBtn);

  /* ---------- 대화 ---------- */
  function scrollToEnd() { requestAnimationFrame(() => { scroller.scrollTop = scroller.scrollHeight; }); }

  function send(text, inputType = 'typed') {
    text = text.trim();
    if (!text || session.pending) return;
    if (!session.started) {
      session.started = true;
      scr.chat.classList.remove('is-empty');
      input.placeholder = '메세지를 입력해 주세요';
      thread.append(V.dateChip(new Date()));
      // GA4: 이 화면에서 처음 보낸 질문 1회만 (새 대화를 열어도 다시 보내지 않음)
      if (!firstMessageTracked) {
        firstMessageTracked = true;
        track('chatbot_first_message', { input_type: inputType });
      }
    }
    thread.append(V.userMsg(text));
    session.history.push({ role: 'user', text });
    input.value = ''; autosize(); syncSend();
    ask(text);
  }

  async function ask(text) {
    session.pending = true; syncSend();
    const placeholder = V.loading();
    thread.append(placeholder); scrollToEnd();
    try {
      const reply = await window.HaruAgent.ask({
        sessionId: session.id,
        message: text,
        history: session.history.slice(0, -1),
        context: { userId: cfg.user.userId, useCheckup: !!(cfg.user.hasCheckup && up().useCheckup), checkupDate: cfg.user.latestCheckupDate }
      });
      placeholder.replaceWith(V.answer(reply));
      const act = reply.action ? ['오늘부터 해볼 행동: ' + reply.action.title, reply.action.text, reply.action.clinic && '상담 가능 병과: ' + reply.action.clinic] : [];
      session.history.push({ role: 'assistant', text: [reply.title, reply.text, ...act].filter(Boolean).join('\n') });
    } catch (err) {
      console.warn('[HARU] agent error', err);
      const errRow = V.error(() => { errRow.remove(); ask(text); });
      placeholder.replaceWith(errRow);
      const failBox = $('#demo-fail'); if (failBox) failBox.checked = false;
    } finally {
      session.pending = false; syncSend(); scrollToEnd();
    }
  }

  function resetChat() {
    session.history = []; session.started = false; session.id = 'local-' + Date.now().toString(36);
    thread.replaceChildren();
    scr.chat.classList.add('is-empty');
    input.placeholder = '궁금한 점을 입력해 주세요.';
    scroller.scrollTop = 0;
  }

  /* ---------- 입력창 ---------- */
  function syncSend() { sendBtn.disabled = session.pending || !input.value.trim(); }
  function autosize() { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 120) + 'px'; }
  input.addEventListener('input', () => { autosize(); syncSend(); });
  input.addEventListener('keydown', (e) => {
    // 한글 조합 중 Enter 는 무시 (IME), Shift+Enter 는 줄바꿈
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); send(input.value); }
  });
  form.addEventListener('submit', (e) => { e.preventDefault(); send(input.value); });
  input.addEventListener('focus', () => { if (session.started) setTimeout(scrollToEnd, 300); });

  /* ---------- 메뉴 ---------- */
  const menu = $('#menu'), menuBtn = $('[data-action="menu"]');
  function toggleMenu(open) { menu.hidden = !open; menuBtn.setAttribute('aria-expanded', String(open)); }
  document.addEventListener('click', (e) => { if (!menu.hidden && !e.target.closest('#menu, [data-action="menu"]')) toggleMenu(false); });

  /* ---------- 안내 캐러셀 점 ---------- */
  const car = $('#intro-carousel'), dots = [...document.querySelectorAll('#intro-dots button')];
  car.addEventListener('scroll', () => {
    const i = Math.round(car.scrollLeft / (car.scrollWidth - car.clientWidth || 1) * (dots.length - 1));
    dots.forEach((d, k) => d.classList.toggle('on', k === i));
  }, { passive: true });
  dots.forEach((d, k) => d.addEventListener('click', () => car.children[k].scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'nearest' })));
  car.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') car.scrollBy({ left: (e.key === 'ArrowRight' ? 1 : -1) * car.clientWidth, behavior: 'smooth' });
  });

  /* ---------- 버튼 동작 ---------- */
  const actions = {
    back() {
      if (!scr.intro.hidden && introReturnsToChat) { introReturnsToChat = false; return show('chat'); }
      leave();
    },
    start() {
      prefs.introSeen = true; store.save(prefs);
      if (introReturnsToChat) { introReturnsToChat = false; return show('chat'); }
      if (cfg.user.hasCheckup && !up().consentDone) return openSheet('onboarding'); // 안내 화면을 뒤에 둔 채로
      show('chat');
    },
    menu() { toggleMenu(menu.hidden); },
    'new-chat'() { toggleMenu(false); resetChat(); },
    'consent-settings'() {
      toggleMenu(false);
      if (!cfg.user.hasCheckup) return toast('연결된 검진 결과가 없어요');
      openSheet('settings');
    },
    'show-intro'() { toggleMenu(false); introReturnsToChat = true; show('intro'); },
    'consent-detail'() {
      const t = $('#screen-terms'); t.hidden = false; t.querySelector('.terms-body').scrollTop = 0;
      t.querySelector('[data-action="terms-close"]').focus({ preventScroll: true });
    },
    'terms-close'(btn) {
      $('#screen-terms').hidden = true; $('.chev').focus({ preventScroll: true });
      // 약관 상세 하단 [확인] = 해당 약관 동의 (상단 뒤로가기는 동의 없이 닫기만)
      if (btn && btn.classList.contains('btn-terms') && !sheet.hidden) { consentBox.checked = true; syncConsentBtn(); }
    },
    'withdrawn-ok'() {
      $('#withdrawn').hidden = true;
      if (window.HaruBridge || cfg.integratedMode) return leave(); // 요약카드 화면으로
      show('intro');
    },
    async 'consent-agree'() {
      if (sheetMode !== 'settings' && !consentBox.checked) return;
      if (cfg.integratedMode) {
        try {
          const res = await fetch(`/api/user/${encodeURIComponent(cfg.user.userId)}/ai-consent`, {
            method: 'POST', credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ agreed: consentBox.checked }),
          });
          if (!res.ok || !(await res.json()).success) throw new Error('consent failed');
        } catch {
          toast('동의 상태를 저장하지 못했어요. 다시 시도해 주세요.');
          return;
        }
      }
      // 동의 철회: 대화 삭제 → 이용 불가 안내 → 요약카드로 (일반 챗봇으로 넘어가지 않음)
      if (sheetMode === 'settings' && !consentBox.checked) {
        up().consentDone = false; up().useCheckup = false; store.save(prefs);
        resetChat(); closeSheet(); renderModeChip(); renderSuggestions();
        $('#withdrawn').hidden = false; $('#withdrawn .btn-primary').focus({ preventScroll: true });
        return;
      }
      if (sheetMode === 'onboarding') track('chatbot_consent_agree'); // GA4: 첫 진입 동의 성공
      up().consentDone = true; up().useCheckup = consentBox.checked; store.save(prefs);
      closeSheet(); renderModeChip(); renderSuggestions();
      if (sheetMode === 'onboarding') show('chat');
      if (sheetMode === 'settings') toast(up().useCheckup ? '검진 결과를 활용해 답변할게요' : '일반 건강정보로만 답변할게요');
    },
    // 동의 시트 바깥(딤)을 누르면: 설정 모드는 닫기만, 첫 진입 동의는 처음 안내 화면으로 돌아감
    'close-sheet'() {
      closeSheet();
      if (sheetMode === 'settings') return;
      introReturnsToChat = false; show('intro'); scr.intro.querySelector('.scroll-area').scrollTop = 0;
    },
    'demo-reset'() { const keep = cfg.user.userId; store.clear(); prefs = { users: {}, mockUserId: keep }; resetChat(); closeSheet(); introReturnsToChat = false; boot(); }
  };
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-action]');
    if (a && actions[a.dataset.action]) return actions[a.dataset.action](a);
    const q = e.target.closest('[data-ask]');
    if (q) send(q.dataset.ask, 'suggested');
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!$('#screen-terms').hidden) actions['terms-close']();
    else if (!menu.hidden) toggleMenu(false);
    else if (!sheet.hidden && sheetMode === 'settings') closeSheet();
  });

  /* ---------- 데모 패널 ---------- */
  const demoToggleBtn = $('#btnToggleDemo');
  const demoPanel = $('#demo');
  if (demoToggleBtn && demoPanel) {
    demoToggleBtn.addEventListener('click', () => {
      demoPanel.classList.toggle('collapsed');
    });
  }

  // 테스트 패널은 화면에서 제거됨. 마크업을 다시 넣으면 그대로 동작하도록 있을 때만 연결
  const demoSel = $('#demo-user');
  if (demoSel) {
    demoSel.replaceChildren(...USERS.map((u) => { const o = document.createElement('option'); o.value = u.userId; o.textContent = `${u.userId} · ${u.summary}`; return o; }));
    demoSel.addEventListener('change', (e) => switchUser(e.target.value));
  }
  const demoFail = $('#demo-fail');
  if (demoFail) demoFail.addEventListener('change', (e) => window.HaruAgent._setFailNext(e.target.checked));

  if (cfg.integratedMode) {
    if ($('#demo')) $('#demo').hidden = true;
    fetch('/api/auth/me', { credentials: 'same-origin', cache: 'no-store' })
      .then((response) => response.json())
      .then((auth) => {
        if (!auth.authenticated || !auth.user) throw new Error('login required');
        const record = auth.health_record?.is_empty_result ? null : auth.health_record?.record;
        const fields = [
          ['수축기 혈압', 'systolic', 'mmHg'], ['이완기 혈압', 'diastolic', 'mmHg'],
          ['공복혈당', 'fasting_blood_glucose', 'mg/dL'],
          ['총콜레스테롤', 'total_cholesterol', 'mg/dL'], ['HDL 콜레스테롤', 'hdl_cholesterol', 'mg/dL'],
          ['LDL 콜레스테롤', 'ldl_cholesterol', 'mg/dL'], ['중성지방', 'triglyceride', 'mg/dL'],
          ['체질량지수(BMI)', 'bmi', 'kg/m²'], ['허리둘레', 'waist', 'cm'], ['혈색소', 'hemoglobin', 'g/dL'],
          ['혈청 크레아티닌', 'serum_creatinine', 'mg/dL'], ['신사구체여과율(eGFR)', 'gfr', 'mL/min/1.73m²'],
          ['AST(SGOT)', 'ast', 'IU/L'], ['ALT(SGPT)', 'alt', 'IU/L'], ['감마지티피(γ-GTP)', 'gamma_gtp', 'IU/L'],
        ];
        cfg.user = {
          userId: auth.user.user_id,
          hasCheckup: !!record,
          latestCheckupDate: record?.checkup_date || null,
          checkupData: record ? {
            date: record.checkup_date,
            overallJudgement: record.evaluations?.overall || '판정 정보 없음',
            items: fields.filter(([, key]) => record[key] != null).map(([name, key, unit]) => ({
              name, label: name, value: record[key], unit, status: '검진 수치',
            })),
          } : null,
        };
        if (auth.user.ai_personalization_agreed) {
          up().consentDone = true;
          up().useCheckup = true;
        } else {
          up().consentDone = false; // 서버에서 동의가 없으면(철회 포함) 다시 동의를 받는다
          up().useCheckup = false;
        }
        store.save(prefs);
        track('chatbot_arrive'); // GA4: 로그인·검진 정보 확인 후 챗봇 화면 도착
        boot();
      })
      .catch(() => {
        const isUnified = window.location.port === '3000' || !window.location.port || window.location.port === '80' || window.location.port === '443';
        window.location.href = isUnified ? '/' : `http://${window.location.hostname}:5001/`;
      });
  } else {
    boot();
  }
}
