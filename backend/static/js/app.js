/**
 * HARU - 건강검진 간편연동 및 회원가입 메인 클라이언트 스크립트
 */

const STATE = {
  currentScreen: "screenIntro",
  socialProvider: "kakao",
  socialUid: "dev_user_kakao_001",
  registrationId: null,
  userId: null,
  loginTypeLevel: "1", // "1": 카카오톡, "6": 네이버
  telecom: "0",        // "0": SKT, "1": KT, "2": LG U+
  timerInterval: null,
  expiresAt: null,
  mockScenario: null,
  isSubmitting: false,
  currentUserData: null,
  currentHealthRecord: null
};

// 약관 전문 텍스트
const TERMS_TEXTS = {
  service: `
    <h4>HARU 서비스 이용약관 (v2026.12.01)</h4>
    <p>제1조 (목적) 본 약관은 주식회사 HARU가 제공하는 건강검진 데이터 연동 및 맞춤형 건강 관리 서비스의 이용조건과 절차를 규정함을 목적으로 합니다.</p>
    <p>제2조 (용어의 정의) "회원"이란 본 약관에 동의하고 소셜 계정 연동 및 본인확인을 거쳐 서비스를 이용하는 자를 말합니다.</p>
    <p>제3조 (회원가입의 성립) 회원가입은 본 약관 및 건강검진 정보 수집·이용 동의 후, 별도 본인확인을 통한 만 19세 이상 성인 검증 및 최초 검진결과 조회/저장이 완료된 시점에 성립합니다.</p>
  `,
  checkup: `
    <h4>건강검진 정보 수집·이용 동의 (v2026.12.01)</h4>
    <p>1. 수집·이용 목적: 국민건강보험공단 건강검진 결과 조회, 만성질환 위험 지표(혈압, 혈당, 콜레스테롤 등) 분석 및 맞춤형 건강 가이드 리포트 제공</p>
    <p>2. 수집 항목: 검진일, 검진기관명, 검진종류, 혈압, 공복혈당, 콜레스테롤 수치, 신체 계측치, 판정소견</p>
    <p>3. 보유 및 이용기간: <strong>회원 탈퇴 시 또는 동의 철회 시까지</strong> 지체 없이 파기 (가입 미완료 시 수집 시점부터 12시간 후 파기)</p>
  `,
  privacy: `
    <h4>개인정보 처리 안내 (회원정보·본인확인) (v2026.12.01)</h4>
    <p>1. 수집 항목: 소셜 계정 식별자, 본명, 생년월일, 휴대전화번호, 통신사</p>
    <p>2. 처리 목적: 회원 식별, 중복 가입 방지, 만 19세 이상 성인 여부 판정, 간편인증 요청</p>
    <p>3. 고유식별정보(주민등록번호)는 일체 수집·저장·전송하지 않습니다.</p>
  `
};

document.addEventListener("DOMContentLoaded", () => {
  initEventListeners();
  checkExistingSession();
});

// ---------------- UI Helpers ----------------
function showScreen(screenId) {
  document.querySelectorAll(".screen").forEach(s => s.classList.remove("active"));
  const target = document.getElementById(screenId);
  if (target) {
    target.classList.add("active");
    STATE.currentScreen = screenId;
    document.getElementById("appViewport").scrollTop = 0;
  }
}

function showSheet(sheetId) {
  document.getElementById("sheetOverlay").style.display = "block";
  document.getElementById(sheetId).style.display = "block";
}

function hideSheet() {
  document.getElementById("sheetOverlay").style.display = "none";
  document.querySelectorAll(".bottom-sheet").forEach(s => s.style.display = "none");
}

function showToast(msg, duration = 3000) {
  const toast = document.getElementById("toastMsg");
  toast.innerText = msg;
  toast.style.display = "block";
  setTimeout(() => {
    toast.style.display = "none";
  }, duration);
}

function showPopup(popupId) {
  document.getElementById("sheetOverlay").style.display = "block";
  document.getElementById(popupId).style.display = "block";
}

function hidePopup(popupId) {
  document.getElementById("sheetOverlay").style.display = "none";
  document.getElementById(popupId).style.display = "none";
}

function logDev(msg) {
  const box = document.getElementById("devStatusLog");
  if (box) {
    const time = new Date().toLocaleTimeString();
    box.innerHTML = `[${time}] ${msg}<br>` + box.innerHTML;
  }
}

// ---------------- Timer Logic (4분 30초) ----------------
function startAuthTimer(expiresAtIso) {
  if (STATE.timerInterval) clearInterval(STATE.timerInterval);
  const targetTime = new Date(expiresAtIso).getTime();

  function update() {
    const now = Date.now();
    const remainMs = targetTime - now;

    if (remainMs <= 0) {
      clearInterval(STATE.timerInterval);
      document.getElementById("timerDisplay").innerText = "00:00";
      showPopup("popupExpired");
      logDev("⚠️ 간편인증 4분 30초 유효시간 만료");
      return;
    }

    const totalSec = Math.floor(remainMs / 1000);
    const min = String(Math.floor(totalSec / 60)).padStart(2, "0");
    const sec = String(totalSec % 60).padStart(2, "0");
    document.getElementById("timerDisplay").innerText = `${min}:${sec}`;
  }

  update();
  STATE.timerInterval = setInterval(update, 1000);
}

// ---------------- Session / Local Storage ----------------
function checkExistingSession() {
  const savedUserId = localStorage.getItem("haru_user_id");
  const headers = savedUserId ? { "X-User-ID": savedUserId } : {};

  // 1. 이미 정상 회원으로 가입 완료된 세션인지 확인
  fetch("/api/auth/me" + (savedUserId ? `?user_id=${savedUserId}` : ""), { headers })
    .then(res => res.json())
    .then(data => {
      if (data.authenticated && data.user) {
        STATE.userId = data.user.user_id;
        localStorage.setItem("haru_user_id", data.user.user_id);
        const rec = data.health_record?.record;
        const isEmpty = data.health_record?.is_empty_result || !rec;
        renderDashboard(data.user, rec, isEmpty);
        if (isEmpty) {
          showScreen("screenResultEmpty");
        } else {
          showScreen("screenDashboard");
        }
        logDev(`✨ 기존 로그인 세션 복원 (${data.user.name || '회원'})`);
        return;
      }

      // 2. 가입 진행 중인 임시 세션이 있는지 확인 (외부 앱 복귀 지원)
      const savedRegId = localStorage.getItem("haru_registration_id");
      if (savedRegId) {
        fetch(`/api/registration/${savedRegId}/status`)
          .then(res => res.json())
          .then(data => {
            if (data.success && !data.is_expired) {
              STATE.registrationId = savedRegId;
              if (data.status === "WAITING_EXTERNAL_AUTH" && data.candiy_session?.expires_at) {
                const exp = new Date(data.candiy_session.expires_at).getTime();
                if (Date.now() < exp) {
                  startAuthTimer(data.candiy_session.expires_at);
                  showScreen("screenAuthWaiting");
                  logDev("🔄 외부 앱 이동 후 복귀 감지: 대기 화면 및 타이머 자동 복원");
                }
              }
            }
          })
          .catch(() => {});
      }
    })
    .catch(() => {});
}

// ---------------- Event Listeners ----------------
function initEventListeners() {
  // 1. 소셜 시작 버튼 (카카오 / 네이버)
  document.getElementById("btnKakaoStart").addEventListener("click", () => {
    STATE.socialProvider = "kakao";
    STATE.loginTypeLevel = "1";
    document.getElementById("pillKakaoAuth").classList.add("selected");
    document.getElementById("pillNaverAuth").classList.remove("selected");
    showSheet("sheetTerms");
  });

  document.getElementById("btnNaverStart").addEventListener("click", () => {
    STATE.socialProvider = "naver";
    STATE.loginTypeLevel = "6";
    document.getElementById("pillNaverAuth").classList.add("selected");
    document.getElementById("pillKakaoAuth").classList.remove("selected");
    showSheet("sheetTerms");
  });

  document.getElementById("sheetOverlay").addEventListener("click", () => {
    hideSheet();
    hidePopup("popupExpired");
    hidePopup("modalTermsDetail");
  });

  // 2. 약관 동의 체크박스 인터랙션
  const cbAll = document.getElementById("cbAgreeAll");
  const cbs = [
    document.getElementById("cbTermService"),
    document.getElementById("cbTermCheckup"),
    document.getElementById("cbTermPrivacy")
  ];

  document.getElementById("itemAgreeAll").addEventListener("click", () => {
    const isChecked = cbAll.classList.contains("checked");
    const next = !isChecked;
    cbAll.classList.toggle("checked", next);
    cbs.forEach(cb => cb.classList.toggle("checked", next));
  });

  cbs.forEach(cb => {
    cb.parentElement.addEventListener("click", (e) => {
      if (e.target.classList.contains("terms-view-link")) return;
      cb.classList.toggle("checked");
      const allChecked = cbs.every(c => c.classList.contains("checked"));
      cbAll.classList.toggle("checked", allChecked);
    });
  });

  // 약관 전문 보기 모달
  document.getElementById("btnViewTermsService").addEventListener("click", () => openTermsModal("service"));
  document.getElementById("btnViewTermsCheckup").addEventListener("click", () => openTermsModal("checkup"));
  document.getElementById("btnViewTermsPrivacy").addEventListener("click", () => openTermsModal("privacy"));
  document.getElementById("btnCloseTermsDetail").addEventListener("click", () => hidePopup("modalTermsDetail"));

  // 3. 약관 동의 후 소셜 로그인 진행
  document.getElementById("btnProceedTerms").addEventListener("click", handleProceedTerms);

  // 4. 가입 이어하기 인터랙션 (S-00-08)
  document.getElementById("btnResumeProceed").addEventListener("click", () => {
    showScreen("screenIdentityInput");
  });

  document.getElementById("btnResumeRestart").addEventListener("click", () => {
    if (STATE.registrationId) {
      fetch(`/api/registration/${STATE.registrationId}/cancel`, { method: "POST" });
    }
    localStorage.removeItem("haru_registration_id");
    STATE.registrationId = null;
    showScreen("screenIntro");
    logDev("🗑️ 가입 진행 계정 취소 및 처음부터 다시 시작");
  });

  // 5. 미성년자 화면에서 처음으로
  document.getElementById("btnMinorBack").addEventListener("click", () => {
    showScreen("screenIntro");
  });

  // 6. 통신사 바텀시트
  document.getElementById("btnOpenTelecomSheet").addEventListener("click", () => {
    showSheet("sheetTelecom");
  });

  document.querySelectorAll(".telecom-option").forEach(opt => {
    opt.addEventListener("click", () => {
      const val = opt.getAttribute("data-telecom-val");
      const name = opt.getAttribute("data-telecom-name");
      document.getElementById("inputTelecom").value = val;
      document.getElementById("selectedTelecomText").innerText = name;
      STATE.telecom = val;
      hideSheet();
    });
  });

  // 7. 인증 수단 토글 (카카오톡 / 네이버)
  document.getElementById("pillKakaoAuth").addEventListener("click", () => {
    STATE.loginTypeLevel = "1";
    document.getElementById("pillKakaoAuth").classList.add("selected");
    document.getElementById("pillNaverAuth").classList.remove("selected");
  });

  document.getElementById("pillNaverAuth").addEventListener("click", () => {
    STATE.loginTypeLevel = "6";
    document.getElementById("pillNaverAuth").classList.add("selected");
    document.getElementById("pillKakaoAuth").classList.remove("selected");
  });

  // S-01-01 입력칸 클릭/포커스 시 예시 문구 사라짐 & 블러 시 복원
  document.querySelectorAll("#formIdentity .form-input").forEach((input) => {
    const defaultPlaceholder = input.getAttribute("placeholder");
    if (defaultPlaceholder) {
      input.addEventListener("focus", () => {
        input.setAttribute("placeholder", "");
      });
      input.addEventListener("blur", () => {
        if (!input.value.trim()) {
          input.setAttribute("placeholder", defaultPlaceholder);
        }
      });
    }
  });

  // 8. 1차 인증 요청 폼 제출
  document.getElementById("formIdentity").addEventListener("submit", handleFirstAuthSubmit);

  // 9. 2차 '인증 했어요' 제출
  document.getElementById("btnSubmitSecondAuth").addEventListener("click", handleSecondAuthSubmit);

  // 10. 만료 팝업 '다시 요청하기'
  document.getElementById("btnPopupRestartAuth").addEventListener("click", () => {
    hidePopup("popupExpired");
    showScreen("screenIdentityInput");
  });

  document.getElementById("btnResendFirstAuth").addEventListener("click", () => {
    showScreen("screenIdentityInput");
  });

  document.getElementById("btnChangeAuthMethod").addEventListener("click", () => {
    showScreen("screenIdentityInput");
  });

  document.getElementById("btnBackToHome").addEventListener("click", () => {
    showScreen("screenIntro");
  });

  // 11. 결과 화면들 CTA
  document.getElementById("btnViewDashboard").addEventListener("click", () => {
    // 건강요약 화면(S-02-03)으로 이동 (Next.js 프론트엔드 연동)
    const host = window.location.hostname || "localhost";
    const targetUrl = STATE.userId ? `http://${host}:3000/summary?user_id=${encodeURIComponent(STATE.userId)}` : `http://${host}:3000/summary`;
    window.location.href = targetUrl;
  });

  document.getElementById("btnRetryFetch").addEventListener("click", () => {
    showScreen("screenAuthWaiting");
  });

  document.getElementById("btnRetrySave").addEventListener("click", handleRetrySave);

  document.getElementById("btnAskAiRuru").addEventListener("click", () => {
    showToast("일반 건강 상담 챗봇 루루가 준비 중입니다. 검진결과가 없어도 일반 건강 질문을 하실 수 있습니다.");
  });

  document.getElementById("btnRetryEmptyFetch").addEventListener("click", () => {
    showScreen("screenIdentityInput");
  });

  document.getElementById("btnLogoutUser").addEventListener("click", () => {
    fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    STATE.userId = null;
    STATE.registrationId = null;
    localStorage.removeItem("haru_registration_id");
    localStorage.removeItem("haru_user_id");
    showScreen("screenIntro");
    logDev("로그아웃 완료");
  });

  // 12. AI 개인화 동의 버튼 (챗봇 첫 진입 시 동의)
  document.getElementById("btnAgreeAiConsent").addEventListener("click", () => {
    if (!STATE.userId) return;
    fetch(`/api/user/${STATE.userId}/ai-consent`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ agreed: true })
    })
    .then(r => r.json())
    .then(data => {
      if (data.success) {
        document.getElementById("aiConsentBanner").style.display = "none";
        showToast("AI 맞춤 건강상담 이용 동의가 완료되었습니다.");
        logDev("✨ [선택] AI 맞춤 답변 이용 동의 저장 완료");
      }
    });
  });

  // 13. 개발 패널 시나리오 버튼들
  document.querySelectorAll(".dev-scenario-btn[data-scenario]").forEach(btn => {
    btn.addEventListener("click", () => {
      const scenario = btn.getAttribute("data-scenario");
      triggerDevScenario(scenario);
    });
  });

  const btnReset = document.getElementById("btnDevResetStorage");
  if (btnReset) {
    btnReset.addEventListener("click", () => {
      if (confirm("테스트 저장소를 모두 초기화할까요?")) {
        fetch("/api/dev/reset", { method: "POST" })
          .then(r => r.json())
          .then(() => {
            localStorage.clear();
            STATE.registrationId = null;
            STATE.userId = null;
            showScreen("screenIntro");
            logDev("🧹 테스트 저장소 초기화 완료");
          });
      }
    });
  }
}

function openTermsModal(type) {
  const content = document.getElementById("termsDetailContent");
  content.innerHTML = TERMS_TEXTS[type] || "";
  showPopup("modalTermsDetail");
}

// ---------------- Social Login & Flow Handlers ----------------
async function handleProceedTerms() {
  const reqService = document.getElementById("cbTermService").classList.contains("checked");
  const reqCheckup = document.getElementById("cbTermCheckup").classList.contains("checked");

  if (!reqService || !reqCheckup) {
    alert("필수 약관(서비스 이용약관, 건강검진 정보 수집·이용 동의)에 모두 동의해 주세요.");
    return;
  }

  hideSheet();

  const agreements = [
    { type: "SERVICE_TERMS", version: "2026.12.01", agreed_at: new Date().toISOString() },
    { type: "CHECKUP_COLLECTION", version: "2026.12.01", agreed_at: new Date().toISOString() },
    { type: "PRIVACY_POLICY", version: "2026.12.01", agreed_at: new Date().toISOString() }
  ];

  logDev(`소셜 로그인 요청: provider=${STATE.socialProvider}, uid=${STATE.socialUid}`);

  try {
    const res = await fetch("/api/auth/social-login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        provider: STATE.socialProvider,
        social_uid: STATE.socialUid,
        agreements: agreements
      })
    });
    const data = await res.json();

    if (!data.success) {
      alert(data.error_message || "소셜 로그인 처리 중 오류가 발생했습니다.");
      return;
    }

    if (data.action === "LOGIN_EXISTING") {
      logDev(`✅ 기존 정상 회원 확인 (${data.user.user_id}) → 건강요약 화면으로 이동`);
      STATE.userId = data.user.user_id;
      if (data.is_empty_result) {
        renderDashboard(data.user, null, true);
        showScreen("screenResultEmpty");
      } else {
        // 기존 회원은 바로 건강요약 화면(S-02-03)으로 이동
        const host = window.location.hostname || "localhost";
        const targetUrl = `http://${host}:3000/summary?user_id=${encodeURIComponent(data.user.user_id)}`;
        window.location.href = targetUrl;
      }
    } else if (data.action === "RESUME_PENDING") {
      logDev(`🔄 유효한 12시간 가입 진행 계정 감지 (${data.registration_id}) → 가입 이어하기`);
      STATE.registrationId = data.registration_id;
      localStorage.setItem("haru_registration_id", data.registration_id);
      
      const expDate = new Date(data.expires_at);
      document.getElementById("resumeExpireNotice").innerText = 
        `입력한 가입 정보는 오늘 ${expDate.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}까지 보관돼요 (12시간)`;
      showScreen("screenResume");
    } else {
      logDev(`🆕 신규 가입 진행 계정 생성 완료 (${data.registration_id}, 12시간 유효)`);
      STATE.registrationId = data.registration_id;
      localStorage.setItem("haru_registration_id", data.registration_id);
      showScreen("screenIdentityInput");
    }
  } catch (err) {
    alert("서버 연결 실패: " + err.message);
  }
}

// ---------------- 1차 간편인증 및 별도 본인확인 ----------------
async function handleFirstAuthSubmit(e) {
  e.preventDefault();
  if (STATE.isSubmitting) return;

  const legalName = document.getElementById("inputLegalName").value.trim();
  const birthdate = document.getElementById("inputBirthdate").value.trim();
  const phoneNo = document.getElementById("inputPhoneNo").value.trim();
  const telecom = document.getElementById("inputTelecom").value;

  if (!legalName || !birthdate || !phoneNo) {
    alert("이름, 생년월일, 휴대전화번호를 모두 입력해 주세요.");
    return;
  }

  STATE.isSubmitting = true;
  document.getElementById("btnSubmitFirstAuth").disabled = true;
  document.getElementById("spinnerFirstAuth").style.display = "block";
  document.getElementById("btnSubmitFirstAuthText").innerText = "본인확인 중...";

  try {
    // 1단계: 별도 본인확인 및 만 19세 성인 판정
    logDev("[1단계] 별도 본인확인 및 만 19세 성인 검증 요청");
    const verifyRes = await fetch(`/api/registration/${STATE.registrationId}/verify-identity`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        legal_name: legalName,
        birthdate: birthdate,
        phone_no: phoneNo,
        telecom: telecom,
        scenario: STATE.mockScenario
      })
    });
    const verifyData = await verifyRes.json();

    if (!verifyData.success) {
      if (verifyData.error_code === "MINOR_USER" || verifyData.is_adult === false) {
        logDev(`🛑 만 19세 미만 미성년자 감지 (만 ${verifyData.age}세) → CANDiY 요청 차단 및 가입 중단`);
        showScreen("screenMinor");
        return;
      }
      alert(verifyData.error_message || "본인확인에 실패했습니다.");
      return;
    }

    logDev(`✅ 성인 확인 완료 (만 ${verifyData.age}세, 본인확인 통과)`);

    // 2단계: CANDiY 1차 간편인증 요청
    document.getElementById("btnSubmitFirstAuthText").innerText = "간편인증 요청 중...";
    logDev(`[2단계] CANDiY 1차 요청: loginType=${STATE.loginTypeLevel}, telecom=${telecom}`);

    const firstRes = await fetch(`/api/registration/${STATE.registrationId}/candiy/first-request`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        login_type: STATE.loginTypeLevel,
        telecom: telecom,
        phone_no: phoneNo
      })
    });
    const firstData = await firstRes.json();

    if (!firstData.success) {
      alert(firstData.error_message || "CANDiY 1차 인증 요청에 실패했습니다.");
      return;
    }

    // 1차 성공 -> 화면 세팅 및 4분 30초 타이머 시작
    const providerName = STATE.loginTypeLevel === "1" ? "카카오톡" : "네이버";
    document.getElementById("targetAuthProviderName").innerText = providerName;
    document.getElementById("guideTargetApp").innerText = providerName;

    startAuthTimer(firstData.expires_at);
    showScreen("screenAuthWaiting");
    logDev(`📱 1차 요청 발급 완료 (4분 30초 유효시간 시작: ~${new Date(firstData.expires_at).toLocaleTimeString()})`);
  } catch (err) {
    alert("오류 발생: " + err.message);
  } finally {
    STATE.isSubmitting = false;
    document.getElementById("btnSubmitFirstAuth").disabled = false;
    document.getElementById("spinnerFirstAuth").style.display = "none";
    document.getElementById("btnSubmitFirstAuthText").innerText = "인증 요청하기";
  }
}

// ---------------- 2차 '인증 했어요' 확인 ----------------
async function handleSecondAuthSubmit() {
  if (STATE.isSubmitting) return;

  STATE.isSubmitting = true;
  document.getElementById("btnSubmitSecondAuth").disabled = true;
  document.getElementById("spinnerSecondAuth").style.display = "block";
  document.getElementById("btnSubmitSecondAuthText").innerText = "인증 확인 중...";

  logDev(`[3단계] '인증했어요' 클릭 → 서버 2차 확인 및 검진결과 조회 시작 (mode=${STATE.mockScenario || 'CANDiY Real API'})`);

  try {
    const res = await fetch(`/api/registration/${STATE.registrationId}/candiy/second-request`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mock_scenario: STATE.mockScenario
      })
    });
    const data = await res.json();

    if (!data.success) {
      // 1. 외부 앱 인증 미완료
      if (data.error_code === "AUTH_NOT_COMPLETED" || data.error_code === "4001") {
        const appName = STATE.loginTypeLevel === "1" ? "카카오톡" : "네이버";
        showToast(`아직 인증이 완료되지 않았어요. ${appName}에서 [인증하기]를 누른 뒤 다시 눌러 주세요.`);
        logDev("⏳ 외부 앱 미완료 상태 응답 → 사용자 안내 및 재확인 대기");
        return;
      }

      // 2. 4분 30초 만료
      if (data.error_code === "EXPIRED_AUTH" || data.requires_new_first_request) {
        clearInterval(STATE.timerInterval);
        showPopup("popupExpired");
        logDev("⏱️ 서버 시각 기준 4분 30초 만료 에러");
        return;
      }

      // 3. 조회 실패
      if (data.error_code === "NHIS_SERVER_ERROR" || data.error_code === "NETWORK_TIMEOUT" || data.error_code === "FETCH_FAILED") {
        showScreen("screenFetchError");
        logDev(`❌ 검진결과 조회 실패 (${data.error_code}) → 가입 미완료 유지`);
        return;
      }

      // 4. 저장 실패
      if (data.error_code === "SAVE_FAILED" || data.error_code === "STORAGE_WRITE_ERROR") {
        showScreen("screenSaveError");
        logDev(`💾 데이터 저장 실패 (${data.error_code}) → 정상 회원 전환 보류`);
        return;
      }

      alert(data.error_message || "검진결과 조회 처리 중 오류가 발생했습니다.");
      return;
    }

    // 성공! 타이머 정지
    clearInterval(STATE.timerInterval);
    STATE.userId = data.user_id;
    if (data.user_id) {
      localStorage.setItem("haru_user_id", data.user_id);
    }
    localStorage.removeItem("haru_registration_id");

    const user = data.user;
    const rec = data.checkup_record;

    // 0건 여부 분기
    if (data.is_empty_result || !rec) {
      logDev(`🔍 조회 성공 · 검진결과 0건 (선택한 조회 기간에 결과 없음) → 정상 회원 전환 완료 및 0건 안내 화면`);
      renderDashboard(user, null, true);
      showScreen("screenResultEmpty");
    } else {
      logDev(`🎉 조회 성공 · 결과 확인 및 저장 완료 → 정상 회원 전환 완료!`);
      const userName = user?.name || "회원";
      const completeNameEl = document.getElementById("completeUserName");
      if (completeNameEl) completeNameEl.innerText = userName;

      const dateStr = rec.checkup_date || "-";
      const orgStr = rec.organization_name || "일반검진";
      const completeMetaEl = document.getElementById("completeCheckupMeta");
      if (completeMetaEl) completeMetaEl.innerText = `${dateStr} · ${orgStr}`;

      renderDashboard(user, rec, false);
      showScreen("screenComplete");
    }
  } catch (err) {
    alert("서버 통신 실패: " + err.message);
  } finally {
    STATE.isSubmitting = false;
    document.getElementById("btnSubmitSecondAuth").disabled = false;
    document.getElementById("spinnerSecondAuth").style.display = "none";
    document.getElementById("btnSubmitSecondAuthText").innerText = "인증 했어요";
  }
}

// ---------------- 저장 재시도 ----------------
async function handleRetrySave() {
  logDev("💾 검진 데이터 저장 재시도 요청");
  try {
    const res = await fetch(`/api/registration/${STATE.registrationId}/retry-save`, { method: "POST" });
    const data = await res.json();
    if (!data.success) {
      alert(data.error_message || "저장 재시도 실패");
      return;
    }
    STATE.userId = data.user_id;
    if (data.is_empty_result) {
      showScreen("screenResultEmpty");
    } else {
      renderDashboard(data.user, data.checkup_record, false);
      showScreen("screenComplete");
    }
    logDev("✅ 저장 재시도 성공 및 정상 회원 전환 완료");
  } catch (err) {
    alert("저장 오류: " + err.message);
  }
}

// ---------------- 대시보드 렌더링 ----------------
function renderDashboard(user, checkup, isEmpty) {
  if (!user) return;
  const userName = user.name || "회원";
  const nameSpan = document.getElementById("dashUserName");
  if (nameSpan) {
    nameSpan.innerText = userName;
  } else {
    document.getElementById("dashUserGreeting").innerText = `${userName}님의 건강검진 리포트`;
  }

  if (isEmpty || !checkup) {
    document.getElementById("dashCheckupMeta").innerText = "선택한 조회 기간에 결과 없음";
    document.getElementById("dashBpVal").innerHTML = `- / - <span style="font-size:14px; color:#8B95A1;">mmHg</span>`;
    document.getElementById("dashGlucoseVal").innerHTML = `- <span style="font-size:14px; color:#8B95A1;">mg/dL</span>`;
    document.getElementById("dashCholVal").innerHTML = `- / - <span style="font-size:14px; color:#8B95A1;">mg/dL</span>`;
    document.getElementById("dashWaistVal").innerText = `- cm`;
    document.getElementById("dashBmiVal").innerText = `-`;
    return;
  }

  const dateStr = checkup.checkup_date || "-";
  const orgStr = checkup.organization_name || "일반검진";
  document.getElementById("dashCheckupMeta").innerText = `${dateStr} · ${orgStr}`;
  
  // 혈압
  if (checkup.systolic && checkup.diastolic) {
    document.getElementById("dashBpVal").innerHTML = `${checkup.systolic} / ${checkup.diastolic} <span style="font-size:14px; font-weight:500; color:#8B95A1;">mmHg</span>`;
  } else if (checkup.blood_pressure_raw) {
    document.getElementById("dashBpVal").innerHTML = `${checkup.blood_pressure_raw} <span style="font-size:14px; font-weight:500; color:#8B95A1;">mmHg</span>`;
  } else {
    document.getElementById("dashBpVal").innerHTML = `- / - <span style="font-size:14px; font-weight:500; color:#8B95A1;">mmHg</span>`;
  }

  // 공복혈당
  if (checkup.fasting_blood_glucose != null) {
    document.getElementById("dashGlucoseVal").innerHTML = `${checkup.fasting_blood_glucose} <span style="font-size:14px; font-weight:500; color:#8B95A1;">mg/dL</span>`;
  } else {
    document.getElementById("dashGlucoseVal").innerHTML = `- <span style="font-size:14px; font-weight:500; color:#8B95A1;">mg/dL</span>`;
  }

  // 총콜레스테롤 / LDL
  const tc = checkup.total_cholesterol != null ? checkup.total_cholesterol : "-";
  const ldl = checkup.ldl_cholesterol != null ? checkup.ldl_cholesterol : "-";
  document.getElementById("dashCholVal").innerHTML = `${tc} / ${ldl} <span style="font-size:14px; font-weight:500; color:#8B95A1;">mg/dL</span>`;

  // 허리둘레 / BMI
  document.getElementById("dashWaistVal").innerText = checkup.waist != null ? `${checkup.waist} cm` : `- cm`;
  document.getElementById("dashBmiVal").innerText = checkup.bmi != null ? `${checkup.bmi}` : `-`;

  // 상태 배지 업데이트
  const bpBadge = document.getElementById("bpStatusBadge");
  if (bpBadge) {
    const evalBp = checkup.evaluations?.bp_eval;
    bpBadge.innerText = evalBp || "확인";
  }

  const glucoseBadge = document.getElementById("glucoseStatusBadge");
  if (glucoseBadge) {
    const evalGlu = checkup.evaluations?.glucose_eval;
    glucoseBadge.innerText = evalGlu || "확인";
  }

  const cholBadge = document.getElementById("cholStatusBadge");
  if (cholBadge) {
    const evalLipid = checkup.evaluations?.lipid_eval;
    cholBadge.innerText = evalLipid || "확인";
  }
}

// ---------------- 개발 시나리오 프리셋 트리거 ----------------
function triggerDevScenario(scenario) {
  STATE.mockScenario = scenario;
  logDev(`▶️ 시나리오 선택: <strong>${scenario}</strong>`);

  if (scenario === "existing_user") {
    STATE.socialProvider = "kakao";
    STATE.socialUid = "existing_kakao_user_999";
    // 기존 회원 생성 시뮬레이션
    fetch("/api/auth/social-login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        provider: "kakao",
        social_uid: STATE.socialUid
      })
    })
    .then(r => r.json())
    .then(data => {
      if (data.action === "LOGIN_EXISTING") {
        logDev("✅ 기존 회원 로그인 성공 → 대시보드로 이동");
        STATE.userId = data.user.user_id;
        renderDashboard(data.user, data.checkup_record, data.is_empty_result);
        showScreen("screenDashboard");
      } else {
        logDev("기존 회원이 없어 먼저 1회 정상 가입을 완료합니다.");
        handleProceedTerms();
      }
    });
    return;
  }

  if (scenario === "diff_social") {
    // 카카오가 아닌 네이버로 독립 가입 테스트
    STATE.socialProvider = "naver";
    STATE.socialUid = "naver_user_" + Date.now();
    STATE.loginTypeLevel = "6";
    showSheet("sheetTerms");
    logDev("🔀 네이버 소셜 계정으로 신규 독립 가입 시도 (DI 차단 없음)");
    return;
  }

  if (scenario === "minor") {
    document.getElementById("inputBirthdate").value = "20100515"; // 만 16세 청소년
    document.getElementById("inputLegalName").value = "김청소년";
    showScreen("screenIdentityInput");
    return;
  }

  if (scenario === "expired_12h") {
    if (!STATE.registrationId) {
      alert("먼저 소셜 로그인을 통해 가입 진행 계정을 생성해 주세요.");
      return;
    }
    // 12시간 만료 시뮬레이션: 서버 상태 강제 EXPIRED
    fetch(`/api/registration/${STATE.registrationId}/status`)
      .then(r => r.json())
      .then(d => {
        logDev("⌛ 12시간 만료 시나리오: 만료 상태 확인 및 처음으로 복귀");
        showToast("가입 유효시간(12시간)이 지났습니다. 처음부터 다시 진행해 주세요.", 4000);
        showScreen("screenIntro");
      });
    return;
  }

  // 그 외 시나리오들은 입력창 또는 폼에서 자동 반영되도록 준비
  showScreen("screenIdentityInput");
}
