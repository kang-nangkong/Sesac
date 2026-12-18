/**
 * HARU - 건강검진 간편연동 및 회원가입 메인 클라이언트 스크립트
 */

// 단일 포트 통합 환경(3000번) 및 기존 환경 요약카드 URL 설정
if (!window.HARU_SUMMARY_URL) {
  const isUnified = window.location.port === "3000" || window.location.port === "" || window.location.port === "80" || window.location.port === "443";
  if (isUnified) {
    window.HARU_SUMMARY_URL = "/summary";
  } else {
    const host = window.location.hostname || "localhost";
    window.HARU_SUMMARY_URL = `http://${host}:3000/summary`;
  }
}

// GA4/GTM 비식별 테스터 ID (?tester=T01 등) 최초 접속 감지 및 보존
(function initTesterId() {
  try {
    const params = new URLSearchParams(window.location.search);
    const tester = params.get("tester");
    const TESTER_REGEX = /^T\d{2,4}$/i;
    if (tester && TESTER_REGEX.test(tester.trim())) {
      localStorage.setItem("haru_tester_id", tester.trim().toUpperCase());
    }
  } catch (e) {
    // localStorage 접근 제한 환경 안전 처리
  }
})();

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

// 노션(Notion) 원문 기반 약관 전문 데이터
const TERMS_DATA = {
  service: {
    title: "1. 필수 서비스 이용 약관",
    date: "시행일: 2026년 12월 1일",
    content: `<h4 class="terms-article-title">제1조 목적</h4>
<p>이 약관은 HARU(이하 "회사")가 제공하는 HARU 서비스의 이용 조건과 절차, 회사와 이용자의 권리·의무 및 책임에 관한 사항을 정합니다.</p>
<h4 class="terms-article-title">제2조 서비스의 내용</h4>
<p>① HARU는 이용자가 본인인증을 거쳐 연동한 국가건강검진 결과를 조회하고, 핵심 지표 요약, 항목별 참고 구간 표시, 직전 검진 대비 변화, 용어 풀이 및 일반적인 건강 행동 안내를 제공합니다.</p>
<p>② 제공하는 검진 항목과 조회 가능한 기간은 정보 제공 기관, 연동 수단 및 실제 수신된 자료에 따라 달라질 수 있습니다.</p>
<p>③ 진료·투약 내역 연동, 추가 설문, 상품 추천 등 현재 제공하지 않는 기능은 도입 시 그 내용과 추가적인 개인정보 처리 사항을 이용 전에 안내하고, 필요한 경우 별도 동의를 받습니다.</p>
<p>④ 예시 데이터로 제공되는 화면에는 실제 이용자의 검진 결과와 구분할 수 있도록 예시임을 표시합니다.</p>
<h4 class="terms-article-title">제3조 서비스의 성격과 이용 시 유의사항</h4>
<p>① HARU의 검진 정보 설명과 건강 행동 안내는 이용자의 건강정보 이해를 돕기 위한 것이며, 의료인의 진찰·진단·처방·치료를 대신하지 않습니다.</p>
<p>② 검진 수치나 서비스 설명만으로 특정 질환의 확진 여부, 현재 치료 상태 또는 약물 복용 필요성을 판단해서는 안 됩니다. 의학적 판단이 필요한 경우 의료기관에 문의해야 합니다.</p>
<p>③ 이용자는 서비스의 안내만을 근거로 처방받은 약을 시작·중단하거나 복용량을 변경해서는 안 됩니다.</p>
<p>④ 회사는 위 안내 문구와 관계없이 관계 법령에 따라 서비스를 운영하고 그에 따른 책임을 부담합니다.</p>
<h4 class="terms-article-title">제4조 이용계약의 체결</h4>
<p>① 회원가입은 소셜 가입 절차를 완료하면 성립하며, 건강검진 정보 연동은 회원가입 후 별도로 진행합니다. 연동에 실패한 경우 회원가입 완료 상태를 유지하고 재시도를 안내합니다.</p>
<p>② 건강검진 정보 연동 시 본인인증 후 확인된 생년월일 또는 연령정보를 기준으로 만 19세 이상 여부를 확인합니다. 만 19세 미만인 경우 검진 연동 및 검진 서비스 이용이 제한됩니다.</p>
<p>③ 회사는 가입과 서비스 제공에 필요한 범위에서 개인정보를 처리하며, 성별·생년월일을 포함한 처리 항목·목적·법적 근거 및 보유기간은 동의 화면과 개인정보 처리방침에서 안내합니다.</p>
<p>④ 중복 가입은 허용하지 않으며, 기존 가입 사실이 확인되면 기존 계정으로 로그인하도록 안내합니다.</p>
<p>⑤ 타인의 정보를 무단으로 사용하거나 권한 없이 타인의 건강정보를 연동해서는 안 됩니다.</p>
<h4 class="terms-article-title">제5조 본인인증 및 건강정보 연동</h4>
<p>① 이용자는 간편인증 등 회사가 안내하는 본인인증 절차를 거쳐 본인의 건강검진 정보를 연동할 수 있습니다. 건강정보 수집·이용 동의는 본인인증 정보를 입력하기 전에 받습니다.</p>
<p>② 회사는 연동 전에 정보의 제공 기관, 연동 사업자, 수신 항목, 이용 목적, 보유기간 및 동의 철회 방법을 안내합니다.</p>
<p>③ 인증 실패, 제공 기관의 장애, 조회 대상 자료의 부재 또는 연동 범위의 제한으로 정보가 수신되지 않을 수 있습니다. 회사는 확인된 사유를 가능한 범위에서 안내합니다.</p>
<p>④ 특정 항목의 값이 수신되지 않았다는 사실만으로 해당 검사를 받지 않았거나 이상이 없다고 단정하지 않으며, 해당 항목은 "결과 없음" 또는 "판정 보류"로 표시합니다.</p>
<p>⑤ 이용자가 건강검진 정보의 연동 해제(수집·이용 동의 철회)를 확정하면, 회사는 신규 조회와 해당 정보의 이용을 즉시 중단하고 회원탈퇴를 처리합니다. 저장된 검진 정보와 이를 기반으로 생성한 관련 정보는 탈퇴 처리 완료 여부와 관계없이 지체 없이 파기합니다. 다만 관계 법령에 따라 보존해야 하는 정보는 해당 법령에서 정한 기간 동안 분리하여 보관합니다.</p>
<div class="terms-table-wrapper"><table class="terms-table"><thead><tr><th>보존 대상</th><th>구체적인 내용</th><th>보존기간</th><th>비고</th></tr></thead><tbody><tr><td>건강정보 시스템의 보안 접속기록</td><td>운영자 등 개인정보취급자가 누구의 정보에 언제 접근해 조회·수정·삭제했는지 남긴 기록</td><td>2년 이상</td><td>안전성 확보조치 기준 제8조</td></tr><tr><td>계약·청약철회 기록</td><td>전자상거래에 해당하는 계약 및 취소 기록</td><td>5년</td><td>해당 거래가 있을 때</td></tr><tr><td>소비자 불만·분쟁처리 기록</td><td>해당 거래와 관련된 불만 접수 및 처리 내역</td><td>3년</td><td>해당 거래가 있을 때</td></tr></tbody></table></div>
<h4 class="terms-article-title">제6조 결과의 표시 및 정정</h4>
<p>① 회사는 확인 가능한 범위에서 검진일, 검진기관, 단위 및 결과 출처를 함께 표시합니다.</p>
<p>② 원본 검진 결과(검진기관의 종합판정·소견 포함)와 회사가 작성한 요약·설명·분류를 구분하여 표시합니다. 검진기관의 소견은 원문 그대로 표시하며 회사가 해석하지 않습니다.</p>
<p>③ 서비스가 표시하는 항목별 구간은 공개된 건강검진 판정 기준을 적용한 참고 정보이며 질환의 진단이 아닙니다. 값이나 성별 정보가 없는 항목은 "판정 보류"로 표시합니다. </p>
<p>④ 이용자는 잘못된 정보의 정정 또는 처리에 관한 문의를 할 수 있습니다. 원본 기관의 기록 수정이 필요한 경우 회사는 가능한 처리 절차를 안내합니다.</p>
<p>⑤ 판정에 필요한 정보가 없는 해당 항목은 '판정 보류'로 표시합니다. 성별 정보가 없는 경우에는 성별 기준이 필요한 항목만 판정 보류합니다.</p>
<p>⑥ 현재 버전에서는 검진 기록을 하나씩 선택하여 삭제하는 기능을 제공하지 않습니다. 개인정보 삭제 요청은 고객지원 이메일로 접수할 수 있으며, 동의 철회 또는 탈퇴에 따른 파기 절차는 별도로 제공합니다.</p>
<h4 class="terms-article-title">제7조 인공지능 활용 안내</h4>
<p>① HARU는 AI챗봇에 생성형 인공지능을 활용하며, 생성형 인공지능이 생성한 답변에는 그 사실을 표시합니다. 회사는 이용자가 AI챗봇에 처음 진입할 때 인공지능 이용 사실과 건강정보 활용 범위를 안내합니다. 검진 정보를 맞춤 답변에 활용하는 선택 동의는 회원가입 단계에서 받지 않고 AI챗봇 첫 진입 시 별도로 받으며, 동의하지 않은 경우 일반적인 건강정보를 제공하는 AI챗봇을 이용할 수 있습니다.</p>
<p>② 인공지능이 생성한 설명에는 부정확하거나 누락된 내용이 있을 수 있습니다. 회사는 오류 신고와 확인을 위한 연락 수단을 제공합니다.</p>
<p>③ 외부 인공지능 사업자에게 개인정보를 처리하도록 하는 경우 회사는 위탁·제3자 제공·국외 이전 여부를 구분하여 필요한 조치를 이행하고, 그 내용을 개인정보 처리방침에 공개합니다.</p>
<p>④ 서비스 제공을 위해 수집한 개인 건강정보를 별도의 적법한 근거 없이 인공지능 모델 학습이나 광고 목적으로 사용하지 않습니다.</p>
<p>⑤ 건강정보 수집·이용 동의 또는 AI 개인화 이용 동의의 철회를 확정하면, 일반·개인화 대화 전체와 대화에 직접 입력한 건강정보, 관련 문맥·캐시를 지체 없이 삭제합니다.</p>
<p>⑥ AI 개인화 동의만 철회하면 회원·검진정보는 유지하고, 과거 대화를 사용하지 않는 새 일반 챗봇 대화를 제공합니다.</p>
<h4 class="terms-article-title">제8조 개인정보 및 건강정보의 보호</h4>
<p>① 회사는 개인정보 처리방침을 공개하고, 일반 개인정보 처리 안내와 건강검진 정보 수집·이용 동의를 구분하여 제공합니다. 건강정보 등 민감정보는 별도 동의를 받아 처리합니다.</p>
<p>② 회사는 개인정보의 처리 목적과 범위에 맞는 안전성 확보조치를 시행하며, 생년월일 등 식별 위험이 있는 정보는 암호화하여 보관합니다.</p>
<p>③ 이용자는 관계 법령에 따라 개인정보의 열람, 정정·삭제, 처리정지 및 동의 철회를 요청할 수 있습니다. 법령상 제한이 있는 경우 회사는 그 사유를 안내합니다.</p>
<p>④ 회사가 관계 법령에서 정한 자동화된 결정을 하는 경우, 이용자는 관련 법령에 따라 설명을 요구하거나 거부할 수 있습니다.</p>
<p>⑤ 회사는 이용자가 조회한 화면, 선택한 버튼, 이용 시각 등 서비스 이용 현황을 분석하기 위한 기록을 가명 식별자로 관리합니다. 검진 수치와 인증 정보는 이러한 이용 분석 기록에 포함하지 않습니다. 이용자 본인의 검진 수치를 결과 조회·요약·상세 화면에 표시하는 것은 이용 분석 기록의 수집과 구분되며, 건강정보 수집·이용 동의 범위에서 처리합니다.</p>
<h4 class="terms-article-title">제9조 이용자의 의무</h4>
<p>이용자는 타인의 개인정보 무단 사용, 인증수단 공유·도용, 서비스의 비정상적 접근, 다른 이용자의 정보 침해 및 관계 법령을 위반하는 행위를 해서는 안 됩니다.</p>
<p>회사는 위반 행위의 내용과 정도에 따라 필요한 범위에서 이용을 제한할 수 있으며, 긴급한 보안 조치가 필요한 경우 등을 제외하고 사유와 이의제기 방법을 안내합니다.</p>
<h4 class="terms-article-title">제10조 서비스의 변경·중단 및 요금</h4>
<p>① 회사는 점검, 장애 대응 또는 서비스 개편 등 필요한 사유로 기능을 변경하거나 일시 중단할 수 있습니다. 예측 가능한 변경·중단은 사전에 안내하고, 긴급한 경우에는 사후에 안내합니다.</p>
<p>② 서비스 이용요금과 유료 기능의 조건은 이용 전에 명확하게 안내합니다. 유료 기능을 도입하는 경우 결제·해지·환불 조건을 별도로 제공하고 필요한 동의를 받습니다.</p>
<h4 class="terms-article-title">제11조 탈퇴·연동 해제·동의 철회</h4>
<p>① 이용자는 서비스에서 안내하는 방법으로 탈퇴, 연동 해제 또는 개인정보 처리 동의 철회를 요청할 수 있습니다.</p>
<p>② 이용자가 건강검진 정보의 수집·이용 동의 철회를 확정하면, 회사는 해당 정보의 신규 조회와 이용을 즉시 중단하고 회원탈퇴를 처리합니다. 이때 정보의 파기와 보존은 제5조제5항 및 이 조 제3항에 따릅니다.</p>
<p>③ 회사는 목적을 달성하거나 보유기간이 종료되는 등 개인정보가 불필요해진 경우 지체 없이 파기합니다. 다른 법령에 따른 보존 의무가 있는 정보는 해당 법적 근거와 기간에 따라 분리하여 보관합니다.</p>
<p>④ 동의 사실 증빙을 위한 동의 이력(동의 항목·동의 여부·일시·약관 버전)은 회원 탈퇴 시까지 분리 보관한 뒤 파기합니다.</p>
<p>⑤ HARU에서 정보를 삭제하더라도 건강검진 기관 등 원본 보유 기관의 기록까지 삭제되는 것은 아닙니다.</p>
<h4 class="terms-article-title">제12조 책임 및 분쟁 해결</h4>
<p>① 회사와 이용자는 각자의 귀책사유로 상대방에게 손해를 발생시킨 경우 관계 법령에 따라 책임을 부담합니다.</p>
<p>② 외부 기관 또는 인공지능을 이용한다는 이유만으로 회사의 고의·과실에 따른 책임을 배제하지 않습니다.</p>
<p>③ 이용자는 아래의 기관에 대해 개인정보 침해에 대한 피해구제, 상담 등을 문의하실 수 있습니다.</p>
<h5 class="terms-sub-heading">▶ 개인정보 침해신고센터 (한국인터넷진흥원 운영)</h5>
<p class="terms-bullet">· 소관업무 : 개인정보 침해사실 신고, 상담 신청</p>
<p class="terms-bullet">· 홈페이지 : privacy.kisa.or.kr</p>
<p class="terms-bullet">· 전화 : (국번없이) 118</p>
<p class="terms-bullet">· 주소 : (58324) 전남 나주시 진흥길 9(빛가람동 301-2) 3층</p>
<h5 class="terms-sub-heading">▶ 개인정보 분쟁조정위원회</h5>
<p class="terms-bullet">· 소관업무 : 개인정보 분쟁조정신청, 집단분쟁조정</p>
<p class="terms-bullet">· 홈페이지 : www.kopico.go.kr</p>
<p class="terms-bullet">· 전화 : (국번없이) 1833-6972</p>
<p class="terms-bullet">· 주소 : (03171) 서울특별시 종로구 세종대로 209 정부서울청사 12층</p>
<h5 class="terms-sub-heading">▶ 대검찰청</h5>
<p class="terms-bullet">· 홈페이지 : www.spo.go.kr</p>
<p class="terms-bullet">· 전화 : (국번없이) 1301</p>
<h5 class="terms-sub-heading">▶ 경찰청</h5>
<p class="terms-bullet">· 홈페이지 : ecrm.police.go.kr</p>
<p class="terms-bullet">· 전화 : (국번없이) 182</p>
<p>④ 이 약관은 대한민국 법령에 따르며, 소송의 관할은 민사소송법 등 관계 법령에 따릅니다.</p>
<p>⑤ 천재지변 등 불가항력 또는 정보 제공 기관의 장애로 서비스를 제공할 수 없는 경우, 회사는 고의 또는 과실이 없는 한 책임을 지지 않습니다.</p>
<p>⑥ 이용자가 입력한 성별·생년월일이 사실과 다르면 판정 기준이 다르게 적용될 수 있습니다. 이용자는 정확한 정보를 입력하고, 잘못된 경우 수정해야 합니다.</p>
<h4 class="terms-article-title">제13조 약관의 변경</h4>
<p>① 회사는 약관을 변경하는 경우 변경 내용, 사유 및 시행일을 시행일 7일 전부터 서비스 내에 공지합니다. 이용자에게 불리하거나 중요한 변경은 시행일 30일 전부터 공지하고 개별적으로 알립니다.</p>
<p>② 법령상 동의가 필요한 사항은 다시 동의를 받으며, 약관 변경 공지만으로 새로운 민감정보 처리나 제3자 제공에 관한 동의를 받은 것으로 처리하지 않습니다.</p>
<p>③ 이용자는 변경된 약관에 동의하지 않으면 시행일 전까지 탈퇴할 수 있습니다.</p>
<h4 class="terms-article-title">제14조 고객 문의 및 권리 행사 접수</h4>
<p>① 이용자는 서비스 이용 문의, 오류 신고, 불만 및 분쟁 접수, 개인정보의 열람·정정·삭제·처리정지 및 동의 철회 요청을 다음 고객지원 이메일로 접수할 수 있습니다.</p>
<p>고객지원 이메일: aa8028962@gmail.com</p>
<p>② 회사는 접수 내용을 확인한 후 필요한 범위에서 본인 여부와 요청 권한을 확인하고 처리 결과를 회신합니다. 개인정보에 관한 권리 행사 요청은 관계 법령에서 정한 절차와 기한에 따라 처리합니다.</p>
<h4 class="terms-article-title">부칙</h4>
<p>이 약관은 2026년 12월 1일부터 적용합니다.</p>`
  },
  ai_chatbot: {
    title: "1-1. [필수] AI 챗봇 이용을 위한 개인정보(건강정보 포함) 수집·이용 동의",
    date: "시행일: 2026년 12월 1일",
    content: `<div class="terms-table-wrapper"><table class="terms-table terms-key-val-table"><thead><tr><th>고지 항목</th><th>내용</th></tr></thead><tbody><tr><td class="terms-td-header">처리 주체</td><td>HARU</td></tr><tr><td class="terms-td-header">이용 목적</td><td>AI 챗봇 답변 제공, 대화 내역 조회·삭제 기능 제공, 답변 오류 확인</td></tr><tr><td class="terms-td-header">수집·이용 항목</td><td>질문 내용, 답변 내용, 작성 일시, 답변 출처, 이용자가 대화에 직접 입력한 건강정보(검사 수치, 증상 등)</td></tr><tr><td class="terms-td-header">보유·이용기간</td><td>작성일로부터 90일 후 자동 파기. 이용자가 대화를 삭제하거나 회원 탈퇴하는 경우 지체 없이 파기</td></tr><tr><td class="terms-td-header">외부 처리</td><td>답변 생성을 위하여 질문 내용을 AI 서비스 사업자가 처리할 수 있습니다. 회원 식별자는 전달하지 않습니다. 수탁자: Google LLC(Google Cloud), 위탁 업무: AI 답변 생성 및 대화 정보 보관. </td></tr><tr><td class="terms-td-header">AI 학습 이용</td><td>대화 내용과 건강정보를 AI 모델 학습에 이용하지 않습니다.</td></tr><tr><td class="terms-td-header">동의 거부</td><td>동의를 거부할 수 있으며, 거부하는 경우 AI 챗봇을 이용할 수 없습니다.</td></tr><tr><td class="terms-td-header">철회 방법</td><td>고객지원 이메일(aa8028962@gmail.com)로 철회를 요청할 수 있습니다.</td></tr><tr><td class="terms-td-header">철회 시 처리</td><td>AI 챗봇 이용을 중단하고, 저장된 대화 전체와 대화에 직접 입력한 건강정보, 관련 문맥·캐시를 지체 없이 파기합니다.</td></tr></tbody></table></div>`
  },
  privacy: {
    title: "2. [필수] 개인정보 처리 안내 (회원정보·본인확인)",
    date: "시행일: 2026년 12월 1일",
    content: `<h4 class="terms-article-title">개인정보 처리 안내 (회원정보·본인확인)</h4>
<p>HARU는 일반 개인정보와 건강검진 정보를 아래와 같이 구분하여 처리합니다.</p>
<div class="terms-table-wrapper">
  <table class="terms-table">
    <thead>
      <tr>
        <th>처리 업무</th>
        <th>처리 항목</th>
        <th>이용 목적</th>
        <th>보유기간</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td class="terms-td-header">회원 관리</td>
        <td>회원 식별자</td>
        <td>회원 식별, 이용권한 관리, 탈퇴 처리</td>
        <td>회원 탈퇴 시까지</td>
      </tr>
      <tr>
        <td class="terms-td-header">연령 확인·검진 기준 적용</td>
        <td>성별, 생년월일 (이용자 입력)</td>
        <td>가입 연령 확인, 성별·연령별 검진 기준 적용</td>
        <td>회원 탈퇴 시까지</td>
      </tr>
      <tr>
        <td class="terms-td-header">본인인증</td>
        <td>이름, 휴대전화번호, 인증 수단 [연동 사업자 확정 후 최종 기재]</td>
        <td>본인 확인, 본인 검진 결과 조회</td>
        <td>인증 완료 즉시 파기 [실제 처리 방식 확인 필요]</td>
      </tr>
      <tr>
        <td class="terms-td-header">동의 기록 관리</td>
        <td>동의 항목·여부·일시, 약관 버전</td>
        <td>동의 사실 증빙</td>
        <td>회원 탈퇴 시까지</td>
      </tr>
      <tr>
        <td class="terms-td-header">문의 처리</td>
        <td>문의 내용, 회신 연락처</td>
        <td>문의 답변, 오류 확인</td>
        <td>처리 완료 후 [기간 확정 필요]</td>
      </tr>
    </tbody>
  </table>
</div>
<p style="font-size:12px; color:#8B95A1; margin-top:10px; line-height:1.5;">
  ※ 주민등록번호는 수집하지 않습니다. 진료·투약 연동 등으로 주민등록번호 입력이 필요한 경우, 실제 처리 주체와 법령상 근거를 확인한 뒤 별도로 안내합니다.
</p>`
  },
  checkup: {
    title: "3. [필수] 건강검진 정보 수집·이용",
    date: "시행일: 2026년 12월 1일",
    content: `<h4 class="terms-article-title">건강검진 정보 수집·이용</h4>
<div class="terms-table-wrapper">
  <table class="terms-table terms-key-val-table">
    <thead>
      <tr>
        <th>고지 항목</th>
        <th>내용</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td class="terms-td-header">처리 주체</td>
        <td>HARU</td>
      </tr>
      <tr>
        <td class="terms-td-header">이용 목적</td>
        <td>본인 검진 결과 조회, 요약·상세 설명, 항목별 참고 구간 및 이전 검진 결과와의 비교 표시, 용어 풀이, 일반적인 건강 행동 안내</td>
      </tr>
      <tr>
        <td class="terms-td-header">수집·이용 항목</td>
        <td>검진 연도·검진일·검진기관명, 키·몸무게·허리둘레·체질량지수, 수축기·이완기 혈압, 공복혈당, 총콜레스테롤·HDL·LDL·중성지방, 혈색소, AST·ALT·γ-GTP, 혈청크레아티닌·신사구체여과율(eGFR), 요단백, 종합판정·검진기관 소견 원문, 해당 정보를 바탕으로 생성한 설명·분류 정보 [MVP 범위 확정 후 최종 기재]</td>
      </tr>
      <tr>
        <td class="terms-td-header">함께 이용하는 정보</td>
        <td>성별·생년월일을 성별·연령별 검진 기준 적용에 사용합니다.</td>
      </tr>
      <tr>
        <td class="terms-td-header">보유·이용기간</td>
        <td>회원 탈퇴 시까지</td>
      </tr>
      <tr>
        <td class="terms-td-header">동의 거부</td>
        <td>동의를 거부할 수 있으며, 거부하면 개인별 건강검진 서비스를 이용할 수 없습니다.</td>
      </tr>
      <tr>
        <td class="terms-td-header">조회 범위</td>
        <td>전년도부터 올해까지는 검진 자료의 조회 범위입니다. 보유·이용기간은 위 기준을 따릅니다.</td>
      </tr>
      <tr>
        <td class="terms-td-header">철회 방법</td>
        <td>고객지원 이메일(aa8028962@gmail.com)</td>
      </tr>
      <tr>
        <td class="terms-td-header">철회 시 처리</td>
        <td>연동 해제 또는 건강검진 정보 수집·이용 동의 철회를 확정하면 신규 조회와 해당 정보의 이용을 즉시 중단하고 회원탈퇴를 처리합니다. 저장된 검진 정보와 관련 생성 정보는 지체 없이 파기합니다. 법령상 보존 의무가 있는 정보는 해당 기간 동안 분리 보관합니다.</td>
      </tr>
    </tbody>
  </table>
</div>`
  }
};

const TERMS_TEXTS = {
  service: TERMS_DATA.service.content,
  ai_chatbot: TERMS_DATA.ai_chatbot.content,
  privacy: TERMS_DATA.privacy.content,
  checkup: TERMS_DATA.checkup.content
};
document.addEventListener("DOMContentLoaded", () => {
  initEventListeners();
  checkExistingSession();
});

// ---------------- UI Helpers ----------------
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

function formatExpirationTime(isoString) {
  if (!isoString) {
    return "입력한 가입 정보는 오늘 오후 11:42까지 보관돼요";
  }
  try {
    const expDate = new Date(isoString);
    const now = new Date();
    const isToday = expDate.toDateString() === now.toDateString();
    const dayDesc = isToday ? "오늘" : "내일";
    let hours = expDate.getHours();
    const minutes = String(expDate.getMinutes()).padStart(2, "0");
    const ampm = hours >= 12 ? "오후" : "오전";
    hours = hours % 12 || 12;
    return `입력한 가입 정보는 ${dayDesc} ${ampm} ${hours}:${minutes}까지 보관돼요`;
  } catch (e) {
    return "입력한 가입 정보는 오늘 오후 11:42까지 보관돼요";
  }
}

function setResumeStep(stepId, state) {
  const row = document.getElementById(stepId);
  if (!row) return;

  row.className = `resume-step-row ${state}`;
  const iconContainer = row.querySelector(".resume-step-icon");
  const statusEl = row.querySelector(".resume-step-status");

  if (state === "done") {
    if (iconContainer) {
      iconContainer.innerHTML = `<svg viewBox="0 0 24 24" class="resume-check-svg"><path d="M5 12l5 5L20 7" fill="none" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    }
    if (statusEl) {
      statusEl.style.display = "inline-block";
      statusEl.innerText = "완료";
    }
  } else if (state === "in-progress") {
    if (iconContainer) {
      iconContainer.innerHTML = `<span class="resume-target-icon"><span class="resume-target-inner"></span></span>`;
    }
    if (statusEl) {
      statusEl.style.display = "inline-block";
      statusEl.innerText = "진행 중";
    }
  } else {
    // waiting
    if (iconContainer) {
      iconContainer.innerHTML = `<span class="resume-dot"></span>`;
    }
    if (statusEl) {
      statusEl.style.display = "none";
      statusEl.innerText = "";
    }
  }
}

function renderResumeScreen(regData) {
  const data = regData || {};
  const status = data.status || data.current_status || "PENDING_REGISTERED";

  // 1. 만료 안내 문구 업데이트
  const noticeEl = document.getElementById("resumeExpireNotice");
  if (noticeEl) {
    noticeEl.innerText = formatExpirationTime(data.expires_at);
  }

  // 2. 가입 진행 상태에 따른 단계별 상태 및 안내 문구 설정
  const descEl = document.getElementById("resumeDesc");

  if (status === "ADULT_CONFIRMED" || data.is_adult === true || data.verified_identity) {
    // 성인/본인인증 완료 상태 -> 검진결과 불러오기 단계로 이어하기
    setResumeStep("resumeStepTerms", "done");
    setResumeStep("resumeStepSocial", "done");
    setResumeStep("resumeStepAge", "done");
    setResumeStep("resumeStepCheckup", "in-progress");
    if (descEl) descEl.innerText = "검진결과 불러오기 단계부터 다시 진행하면 돼요";
    STATE.resumeNextScreen = (status === "WAITING_EXTERNAL_AUTH") ? "screenAuthWaiting" : "screenProgress";
  } else {
    // 기본: 약관/소셜 완료, 나이 확인(본인인증) 진행 중
    setResumeStep("resumeStepTerms", "done");
    setResumeStep("resumeStepSocial", "done");
    setResumeStep("resumeStepAge", "in-progress");
    setResumeStep("resumeStepCheckup", "waiting");
    if (descEl) descEl.innerText = "본인인증 단계부터 다시 진행하면 돼요";
    STATE.resumeNextScreen = "screenIdentityInput";
  }
}

function setS08Step(stepNum, state) {
  const stepEl = document.getElementById(`s08Step${stepNum}`);
  if (!stepEl) return;

  stepEl.className = `s08-step-row ${state}`;
  const iconContainer = stepEl.querySelector(".s08-step-icon");
  const statusEl = stepEl.querySelector(".s08-step-status");

  if (state === "done") {
    if (iconContainer) {
      iconContainer.innerHTML = `<svg viewBox="0 0 24 24" class="s08-check-svg"><path d="M5 12l5 5L20 7" fill="none" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    }
    if (statusEl) statusEl.innerText = "완료";
  } else if (state === "in-progress") {
    if (iconContainer) {
      iconContainer.innerHTML = `<span class="s08-spinner"></span>`;
    }
    if (statusEl) statusEl.innerText = "진행 중";
  } else {
    // waiting
    if (iconContainer) {
      iconContainer.innerHTML = `<span class="s08-dot"></span>`;
    }
    if (statusEl) statusEl.innerText = "";
  }
}

function updateS08Progress(step1, step2, step3) {
  setS08Step(1, step1);
  setS08Step(2, step2);
  setS08Step(3, step3);
}

// 화면 ID와 사용자 표시 이름 매핑
const SCREEN_NAMES = {
  screenIntro: "S-00-01 인트로 / 시작",
  screenSplash01: "S-00-02_splash01 (검진 결과 연동 안내 1)",
  screenSplash02: "S-00-02_splash02 (검진 결과 연동 안내 2)",
  screenResume: "S-00-05 가입 이어하기 안내",
  screenMinor: "S-00-07 만 19세 미만 제한",
  screenIdentityInput: "S-01-02 본인확인 정보 입력",
  screenAuthWaiting: "S-01-03/05 간편인증 대기",
  screenProgress: "S-01-08 검진 조회 및 분석 진행",
  screenComplete: "S-01-06/07 연동 및 분석 완료",
  screenResultEmpty: "S-01-11 검진 결과 0건 안내",
  screenFetchError: "S-01-09 검진 결과 조회 실패",
  screenSaveError: "S-01-10 검진 데이터 저장 실패",
  popupExpired: "인증 유효시간(4:30) 만료 팝업"
};

function updateCurrentScreenDisplay(screenId) {
  const el = document.getElementById("currentScreenNameText");
  if (el) {
    el.innerText = SCREEN_NAMES[screenId] || screenId;
  }
}

function setSelectedCaseDisplay(title, btnElement) {
  const el = document.getElementById("currentSelectedCaseText");
  if (el) {
    el.innerText = title;
  }
  document.querySelectorAll(".test-case-item").forEach(item => item.classList.remove("is-active-case"));
  if (btnElement) {
    const parent = btnElement.closest(".test-case-item");
    if (parent) parent.classList.add("is-active-case");
  }
}

function showScreen(screenId) {
  if (screenId === "screenAnalyzing") {
    screenId = "screenProgress";
  }
  if (screenId === "screenAuthPending") {
    screenId = "screenAuthWaiting";
    const authWaitingEl = document.getElementById("screenAuthWaiting");
    if (authWaitingEl) authWaitingEl.classList.add("is-s05");
  } else if (screenId === "screenIdentityInput" || screenId === "screenIntro") {
    const authWaitingEl = document.getElementById("screenAuthWaiting");
    if (authWaitingEl) authWaitingEl.classList.remove("is-s05");
  }

  const appViewport = document.getElementById("appViewport");
  const deviceContainer = document.querySelector(".mobile-device-container");

  if (screenId === "screenSplash01" || screenId === "screenSplash02") {
    if (deviceContainer) {
      deviceContainer.classList.add("splash-active");
    }
    document.querySelectorAll(".screen").forEach(s => {
      if (s.id !== "screenSplashContainer") {
        s.classList.remove("active", "slide-out-left", "slide-in-right", "slide-out-right", "slide-in-left");
      }
    });
    const splashContainer = document.getElementById("screenSplashContainer");
    const track = document.getElementById("splashSliderTrack");
    const splashCta = document.getElementById("splashBottomCta");
    if (splashContainer) splashContainer.classList.add("active");
    if (track) {
      if (screenId === "screenSplash01") {
        track.classList.remove("slide-2");
        if (splashCta) splashCta.classList.remove("is-slide-2");
      } else {
        track.classList.add("slide-2");
        if (splashCta) splashCta.classList.add("is-slide-2");
      }
    }
    if (appViewport) {
      appViewport.classList.add("splash-active");
      appViewport.scrollTop = 0;
    }
    STATE.currentScreen = screenId;
    updateCurrentScreenDisplay(screenId);
    return;
  }

  if (deviceContainer) {
    deviceContainer.classList.remove("splash-active");
  }
  if (appViewport) {
    appViewport.classList.remove("splash-active");
  }

  document.querySelectorAll(".screen").forEach(s => {
    s.classList.remove("active", "slide-out-left", "slide-in-right", "slide-out-right", "slide-in-left");
  });
  const target = document.getElementById(screenId);
  if (target) {
    target.classList.add("active");
    STATE.currentScreen = screenId;
    updateCurrentScreenDisplay(screenId);
    if (appViewport) appViewport.scrollTop = 0;
  }
  if (screenId === "screenIdentityInput" || screenId === "screenAuthWaiting" || screenId === "screenProgress") {
    sessionStorage.setItem("haru_relink_screen", screenId);
  } else if (screenId === "screenComplete" || screenId === "screenIntro" || screenId === "screenSplash01" || screenId === "screenSplash02" || screenId === "screenResume") {
    sessionStorage.removeItem("haru_relink_screen");
    sessionStorage.removeItem("haru_auth_expires_at");
    sessionStorage.removeItem("haru_auth_provider");
  }
  if (screenId === "screenAuthWaiting") {
    const providerName = STATE.loginTypeLevel === "6" ? "네이버" : "카카오톡";
    const titleProvider = document.getElementById("targetAuthProviderName");
    if (titleProvider) titleProvider.innerText = providerName;
    const guideApp = document.getElementById("guideTargetApp");
    if (guideApp) guideApp.innerText = providerName;
  }
}

function showSheet(sheetId) {
  const overlay = document.getElementById("sheetOverlay");
  const sheet = document.getElementById(sheetId);
  if (overlay) {
    overlay.style.display = "block";
    overlay.style.opacity = "1";
    overlay.style.transition = "";
  }
  if (sheet) {
    sheet.style.display = "block";
    sheet.style.transform = "";
    sheet.style.transition = "";
  }
}

function hideSheet() {
  const overlay = document.getElementById("sheetOverlay");
  if (overlay) {
    overlay.style.display = "none";
    overlay.style.opacity = "";
    overlay.style.transition = "";
  }
  document.querySelectorAll(".bottom-sheet").forEach(s => {
    s.style.display = "none";
    s.style.transform = "";
    s.style.transition = "";
  });
}

function showToast(msg, duration = 3000) {
  const toast = document.getElementById("toastMsg");
  if (!toast) return;
  toast.textContent = msg;
  toast.style.display = "block";
  if (window._toastTimer) clearTimeout(window._toastTimer);
  if (duration > 0) {
    window._toastTimer = setTimeout(() => {
      toast.style.display = "none";
    }, duration);
  }
}

function showRetryNotice(msg, onRetry) {
  window._retryStatusCallback = onRetry;
  showToast(msg, 8000);
  const toast = document.getElementById("toastMsg");
  if (!toast) return;

  const retryBtn = document.createElement("button");
  retryBtn.type = "button";
  retryBtn.id = "btnRetryStatusCheck";
  retryBtn.className = "toast-retry-btn";
  retryBtn.textContent = "다시 시도";
  retryBtn.style.marginLeft = "8px";
  retryBtn.style.padding = "3px 10px";
  retryBtn.style.backgroundColor = "#3182F6";
  retryBtn.style.color = "#FFFFFF";
  retryBtn.style.border = "none";
  retryBtn.style.borderRadius = "6px";
  retryBtn.style.fontSize = "12px";
  retryBtn.style.fontWeight = "600";
  retryBtn.style.cursor = "pointer";

  retryBtn.onclick = (e) => {
    e.stopPropagation();
    toast.style.display = "none";
    if (window._retryStatusCallback) window._retryStatusCallback();
  };

  toast.appendChild(retryBtn);
}
window.retryRelinkStatus = () => checkExistingSession();

function clearRelinkSessionState() {
  localStorage.removeItem("haru_registration_id");
  sessionStorage.removeItem("haru_checkup_retrieving");
  sessionStorage.removeItem("haru_checkup_reg_id");
  sessionStorage.removeItem("haru_relink_screen");
  sessionStorage.removeItem("haru_auth_expires_at");
  sessionStorage.removeItem("haru_auth_provider");
}

function showPopup(popupId) {
  document.getElementById("sheetOverlay").style.display = "block";
  document.getElementById(popupId).style.display = "block";
}

function hidePopup(popupId) {
  document.getElementById("sheetOverlay").style.display = "none";
  document.getElementById(popupId).style.display = "none";
}

async function resetExpiredRegistrationState() {
  const expiredId = STATE.registrationId || localStorage.getItem("haru_registration_id");
  if (expiredId) {
    try {
      await fetch(`/api/registration/${expiredId}/cancel`, { method: "POST" });
    } catch (e) {}
  }

  // localStorage의 user_id만으로 판단하지 않고 /api/auth/me 결과로 로그인 여부 판정
  let isAuthenticatedMember = false;
  try {
    const meRes = await fetch("/api/auth/me", { credentials: "same-origin" });
    const meData = await meRes.json();
    if (meData.authenticated && meData.user) {
      isAuthenticatedMember = true;
      STATE.userId = meData.user.user_id;
      localStorage.setItem("haru_user_id", meData.user.user_id);
    }
  } catch (e) {}

  if (!isAuthenticatedMember) {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch (e) {}
    STATE.userId = null;
    localStorage.removeItem("haru_user_id");
  }

  STATE.registrationId = null;
  STATE.candiySession = null;
  if (STATE.timerInterval) {
    clearInterval(STATE.timerInterval);
    STATE.timerInterval = null;
  }
  localStorage.removeItem("haru_registration_id");
  sessionStorage.removeItem("haru_checkup_retrieving");
  sessionStorage.removeItem("haru_checkup_reg_id");
  logDev("🗑️ 만료된 가입 진행 계정 브라우저/서버 세션 안전 정리 완료");
}

async function handleRegistrationExpired() {
  // localStorage의 user_id만으로 판단하지 않고 /api/auth/me 결과 사용
  let isMember = false;
  try {
    const meRes = await fetch("/api/auth/me", { credentials: "same-origin" });
    const meData = await meRes.json();
    if (meData.authenticated && meData.user) {
      isMember = true;
      STATE.userId = meData.user.user_id;
    }
  } catch (e) {}

  if (isMember) {
    logDev("ℹ️ 정상 회원 세션 유지 중: 오래된 가입 진행 세션 정보만 정리");
    await resetExpiredRegistrationState();
    return;
  }

  logDev("⚠️ 가입 진행 계정 12시간 만료 감지 → 만료 안내 팝업 노출");
  await resetExpiredRegistrationState();
  showPopup("popupRegistrationExpired");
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
async function checkExistingSession() {
  try {
    // 1. 서버 세션 인증 상태 확인 (/api/auth/me)
    const meRes = await fetch("/api/auth/me", { credentials: "same-origin" });
    const meData = await meRes.json();

    if (meData.authenticated && meData.user) {
      const authUser = meData.user;
      STATE.userId = authUser.user_id;
      localStorage.setItem("haru_user_id", authUser.user_id);

      // 진행 중인 재연동 registration_id가 있는지 확인
      const savedRegId = localStorage.getItem("haru_registration_id") || sessionStorage.getItem("haru_checkup_reg_id");
      if (savedRegId) {
        let isConfirmedCleared = false;
        let isTemporaryError = false;

        try {
          const regRes = await fetch(`/api/registration/${savedRegId}/status`);
          if (!regRes.ok && regRes.status >= 500) {
            isTemporaryError = true;
          } else if (regRes.status === 404) {
            // 서버에 존재하지 않는 ID (확인된 무효 세션)
            isConfirmedCleared = true;
            clearRelinkSessionState();
          } else {
            const regData = await regRes.json();
            if (regData.success) {
              if (regData.user_id === authUser.user_id) {
                if (!regData.is_expired && regData.status !== "EXPIRED" && regData.status !== "COMPLETED") {
                  STATE.registrationId = savedRegId;
                  logDev(`🔄 기존 회원(${authUser.name || authUser.user_id})의 진행 중인 재연동 세션(${savedRegId}) 감지 → 재연동 화면 우선 복원`);

                  // A. 새로고침 전 조회 진행 중이었거나 서버에서 2차 조회가 진행 중인 경우: screenProgress 복원 및 폴링
                  const isRetrieving = sessionStorage.getItem("haru_checkup_retrieving") === "true";
                  if (isRetrieving || regData.status === "CANDIY_SECOND_REQUESTED" || regData.candiy_session?.is_processing_second) {
                    logDev("🔄 재연동 조회 진행 중 복원: 중복 요청 방지 및 screenProgress 진행 화면 복원");
                    updateS08Progress("done", "in-progress", "waiting");
                    showScreen("screenProgress");
                    pollCheckupStatus(savedRegId);
                    return;
                  }

                  // B. 외부 인증 앱 복귀: 1차 인증 완료 후 대기 화면 및 타이머 복원
                  if (regData.status === "WAITING_EXTERNAL_AUTH" && regData.candiy_session?.expires_at) {
                    const exp = new Date(regData.candiy_session.expires_at).getTime();
                    sessionStorage.setItem("haru_auth_expires_at", regData.candiy_session.expires_at);
                    sessionStorage.setItem("haru_auth_provider", regData.candiy_session.loginTypeLevel || STATE.loginTypeLevel || "1");
                    if (Date.now() < exp) {
                      startAuthTimer(regData.candiy_session.expires_at);
                      showScreen("screenAuthWaiting");
                      const authWaitingEl = document.getElementById("screenAuthWaiting");
                      if (authWaitingEl) authWaitingEl.classList.add("is-s05");
                      const providerName = (regData.candiy_session.loginTypeLevel === "1" || STATE.loginTypeLevel === "1") ? "카카오톡" : "네이버";
                      const targetAppEl = document.getElementById("targetAuthProviderName");
                      if (targetAppEl) targetAppEl.innerText = providerName;
                      const guideAppEl = document.getElementById("guideTargetApp");
                      if (guideAppEl) guideAppEl.innerText = providerName;
                      logDev("🔄 외부 인증 앱 복귀 감지: 재연동 인증 대기 화면 및 타이머 복원");
                      return;
                    } else {
                      // 4분 30초 유효시간 만료
                      showScreen("screenAuthWaiting");
                      showPopup("popupExpired");
                      logDev("⚠️ 재연동 간편인증 4분 30초 유효시간 만료 복원");
                      return;
                    }
                  }

                  // C. 본인인증 정보 입력 단계
                  showScreen("screenIdentityInput");
                  logDev("🔄 재연동 본인인증 정보 입력 화면 복원");
                  return;
                } else if (regData.is_expired || regData.status === "EXPIRED") {
                  // 서버가 12시간 만료 확인한 경우에만 해당 ID 정리
                  isConfirmedCleared = true;
                  logDev("⚠️ 재연동 세션 12시간 만료 확인 → 임시 세션 정리 및 재시도 화면 준비");
                  clearRelinkSessionState();
                  STATE.registrationId = null;
                  STATE.candiySession = null;
                  if (STATE.timerInterval) {
                    clearInterval(STATE.timerInterval);
                    STATE.timerInterval = null;
                  }
                  showToast("재연동 유효시간이 만료되었습니다. 다시 시도해 주세요.");
                  await relinkCheckupForCurrentUser();
                  return;
                } else if (regData.status === "COMPLETED") {
                  // 서버가 완료 확인한 경우에만 해당 ID 정리
                  isConfirmedCleared = true;
                  clearRelinkSessionState();
                }
              } else {
                // 서버가 다른 회원 소유 확인한 경우에만 해당 ID 정리
                isConfirmedCleared = true;
                logDev(`⚠️ 세션 소유자 불일치(요청 회원: ${authUser.user_id}, 세션 회원: ${regData.user_id}) -> 정리`);
                clearRelinkSessionState();
              }
            } else {
              if (regData.error_code === "NOT_FOUND") {
                isConfirmedCleared = true;
                clearRelinkSessionState();
              } else {
                isTemporaryError = true;
              }
            }
          }
        } catch (e) {
          logDev("재연동 상태 확인 실패 (네트워크/통신 오류): " + e.message);
          isTemporaryError = true;
        }

        if (isTemporaryError) {
          // 네트워크 오류나 일시적 서버 오류로 실패 시:
          // registration_id 삭제 및 이전 0건 화면 이동 금지! 진행 상태 보존 및 재시도 안내 표시
          STATE.registrationId = savedRegId;
          logDev(`⚠️ 재연동 상태 확인 일시 오류 (5xx/네트워크): registration_id(${savedRegId}) 보존 및 재시도 안내 표시`);

          const lastScreen = sessionStorage.getItem("haru_relink_screen") || "screenIdentityInput";
          if (lastScreen === "screenAuthWaiting") {
            const expAt = sessionStorage.getItem("haru_auth_expires_at");
            const provider = sessionStorage.getItem("haru_auth_provider") || "1";
            const providerName = provider === "1" ? "카카오톡" : "네이버";
            const titleEl = document.getElementById("targetAuthProviderName");
            if (titleEl) titleEl.innerText = providerName;
            const guideEl = document.getElementById("guideTargetApp");
            if (guideEl) guideEl.innerText = providerName;

            if (expAt && new Date(expAt).getTime() > Date.now()) {
              startAuthTimer(expAt);
            }
            showScreen("screenAuthWaiting");
            const authWaitingEl = document.getElementById("screenAuthWaiting");
            if (authWaitingEl) authWaitingEl.classList.add("is-s05");
          } else if (lastScreen === "screenProgress") {
            updateS08Progress("done", "in-progress", "waiting");
            showScreen("screenProgress");
          } else {
            showScreen("screenIdentityInput");
          }

          showRetryNotice("상태 확인 중 일시적인 네트워크 오류가 발생했습니다.", () => checkExistingSession());
          return;
        }

        if (!isConfirmedCleared) {
          // 서버가 만료·완료·다른 회원 소유를 확인하지 않은 경우 임의로 ID를 정리하거나 화면 전환하지 않음
          return;
        }
      }

      clearRelinkSessionState();

      // 진행 중인 재연동이 없는 경우: 기존 검진 결과 화면 복원
      // 1. 검진 기록이 정상적으로 존재하는 회원 -> 대시보드 직행
      if (authUser.has_checkup_data && meData.health_record?.record) {
        const host = window.location.hostname || "localhost";
        window.location.href = window.HARU_SUMMARY_URL || `http://${host}:3000/summary`;
        logDev(`✨ 기존 로그인 세션 복원 (검진 결과 있음, ${authUser.name || '회원'})`);
        return;
      }

      // 2. CANDiY 조회가 정상 완료되었고 실제 응답 결과가 0건인 경우만 screenResultEmpty 표시
      if (meData.health_record && meData.health_record.is_empty_result === true) {
        showScreen("screenResultEmpty");
        logDev(`✨ 기존 로그인 세션 복원 (검진 결과 0건 확인 회원, ${authUser.name || '회원'})`);
        return;
      }

      // 3. 미연동 또는 검진 데이터 누락 회원 -> 연동 세션 준비
      logDev(`⚠️ 가입 완료 회원이나 검진 데이터 미연동 상태 (${authUser.user_id}) -> 연동 세션 준비`);
      await relinkCheckupForCurrentUser();
      return;
    }

    // 2. 비로그인 상태인 경우: 가입 진행 중 세션 확인
    const savedRegId = localStorage.getItem("haru_registration_id") || sessionStorage.getItem("haru_checkup_reg_id");
    const isRetrieving = sessionStorage.getItem("haru_checkup_retrieving") === "true";

    if (savedRegId) {
      const statusRes = await fetch(`/api/registration/${savedRegId}/status`);
      const data = await statusRes.json();

      if (data.success && !data.is_expired && data.status !== "EXPIRED") {
        if (data.status === "COMPLETED") {
          localStorage.removeItem("haru_registration_id");
          showScreen("screenIntro");
          return;
        }
        STATE.registrationId = savedRegId;

        // 새로고침 전 조회 진행 중이었거나 서버에서 2차 조회가 진행 중인 경우: 중복 요청 없이 screenProgress 화면 복원 및 폴링
        if (isRetrieving || data.status === "CANDIY_SECOND_REQUESTED" || data.candiy_session?.is_processing_second) {
          logDev("🔄 검진결과 조회 진행 중 감지: 중복 요청 방지 및 screenProgress 진행 화면 복원");
          updateS08Progress("done", "in-progress", "waiting");
          showScreen("screenProgress");
          pollCheckupStatus(savedRegId);
          return;
        }

        if (data.status === "WAITING_EXTERNAL_AUTH" && data.candiy_session?.expires_at) {
          const exp = new Date(data.candiy_session.expires_at).getTime();
          if (Date.now() < exp) {
            startAuthTimer(data.candiy_session.expires_at);
            showScreen("screenAuthWaiting");
            logDev("🔄 외부 앱 이동 후 복귀 감지: 대기 화면 및 타이머 자동 복원");
            return;
          }
        }

        // 가입 진행 계정 복원 -> S-00-08 가입 이어하기 화면 표시
        logDev("🔄 가입 진행 중 계정 감지: S-00-08 가입 이어하기 화면 표시");
        renderResumeScreen(data);
        showScreen("screenResume");
      } else {
        logDev(`⚠️ 저장된 가입 진행 계정(${savedRegId}) 만료/무효 확인 → 초기화 및 안내`);
        await handleRegistrationExpired();
      }
    }
  } catch (err) {
    logDev("세션 확인 중 오류: " + err.message);
  }
}

function preloadSplashAssets() {
  const assets = [
    "/static/splash/splash01_card_bp.png",
    "/static/splash/splash01_character_heart.png",
    "/static/splash/splash01_card_cholesterol.png",
    "/static/splash/splash02_report_card.png"
  ];
  assets.forEach(src => {
    const img = new Image();
    img.src = src;
    if (img.decode) {
      img.decode().catch(() => {});
    }
  });
}

// ---------------- Event Listeners ----------------
function initEventListeners() {
  preloadSplashAssets();
  // 1. 소셜 시작 버튼 (카카오 / 네이버) -> S-00-01 BS (약관 동의 바텀시트) 표시
  document.getElementById("btnKakaoStart").addEventListener("click", () => {
    STATE.socialProvider = "kakao";
    STATE.loginTypeLevel = "1";
    const pillKakao = document.getElementById("pillKakaoAuth");
    const pillNaver = document.getElementById("pillNaverAuth");
    if (pillKakao) pillKakao.classList.add("selected");
    if (pillNaver) pillNaver.classList.remove("selected");
    openSignupTermsSheet();
  });

  document.getElementById("btnNaverStart").addEventListener("click", () => {
    STATE.socialProvider = "naver";
    STATE.loginTypeLevel = "6";
    const pillNaver = document.getElementById("pillNaverAuth");
    const pillKakao = document.getElementById("pillKakaoAuth");
    if (pillNaver) pillNaver.classList.add("selected");
    if (pillKakao) pillKakao.classList.remove("selected");
    openSignupTermsSheet();
  });

  // 1-1. S-00-01 BS 약관 인터랙션 (전체 동의 / 개별 항목 4개 / 전문 모달 / 진행)
  const boxAgreeAll = document.getElementById("boxBsAgreeAll");
  if (boxAgreeAll) {
    boxAgreeAll.addEventListener("click", () => {
      const cbAll = document.getElementById("cbBsAgreeAll");
      const cbService = document.getElementById("cbBsTermService");
      const cbChatbot = document.getElementById("cbBsTermChatbot");
      const cbPrivacy = document.getElementById("cbBsTermPrivacy");
      const cbCheckup = document.getElementById("cbBsTermCheckup");
      const nextChecked = !cbAll.classList.contains("checked");

      cbAll.classList.toggle("checked", nextChecked);
      if (cbService) cbService.classList.toggle("checked", nextChecked);
      if (cbChatbot) cbChatbot.classList.toggle("checked", nextChecked);
      if (cbPrivacy) cbPrivacy.classList.toggle("checked", nextChecked);
      if (cbCheckup) cbCheckup.classList.toggle("checked", nextChecked);
      updateSignupTermsButtonState();
    });
  }

  const itemService = document.getElementById("itemBsTermService");
  if (itemService) {
    itemService.addEventListener("click", () => {
      const cbService = document.getElementById("cbBsTermService");
      if (cbService) cbService.classList.toggle("checked");
      updateSignupTermsButtonState();
    });
  }

  const itemChatbot = document.getElementById("itemBsTermChatbot");
  if (itemChatbot) {
    itemChatbot.addEventListener("click", () => {
      const cbChatbot = document.getElementById("cbBsTermChatbot");
      if (cbChatbot) cbChatbot.classList.toggle("checked");
      updateSignupTermsButtonState();
    });
  }

  const itemPrivacy = document.getElementById("itemBsTermPrivacy");
  if (itemPrivacy) {
    itemPrivacy.addEventListener("click", () => {
      const cbPrivacy = document.getElementById("cbBsTermPrivacy");
      if (cbPrivacy) cbPrivacy.classList.toggle("checked");
      updateSignupTermsButtonState();
    });
  }

  const itemCheckup = document.getElementById("itemBsTermCheckup");
  if (itemCheckup) {
    itemCheckup.addEventListener("click", () => {
      const cbCheckup = document.getElementById("cbBsTermCheckup");
      if (cbCheckup) cbCheckup.classList.toggle("checked");
      updateSignupTermsButtonState();
    });
  }

  const btnViewBsService = document.getElementById("btnViewBsTermService");
  if (btnViewBsService) {
    btnViewBsService.addEventListener("click", (e) => {
      e.stopPropagation();
      openTermsModal("service", "bs");
    });
  }

  const btnViewBsChatbot = document.getElementById("btnViewBsTermChatbot");
  if (btnViewBsChatbot) {
    btnViewBsChatbot.addEventListener("click", (e) => {
      e.stopPropagation();
      openTermsModal("ai_chatbot", "bs");
    });
  }

  const btnViewBsPrivacy = document.getElementById("btnViewBsTermPrivacy");
  if (btnViewBsPrivacy) {
    btnViewBsPrivacy.addEventListener("click", (e) => {
      e.stopPropagation();
      openTermsModal("privacy", "bs");
    });
  }

  const btnViewBsCheckup = document.getElementById("btnViewBsTermCheckup");
  if (btnViewBsCheckup) {
    btnViewBsCheckup.addEventListener("click", (e) => {
      e.stopPropagation();
      openTermsModal("checkup", "bs");
    });
  }

  const btnProceedBsTerms = document.getElementById("btnProceedBsTerms");
  if (btnProceedBsTerms) {
    btnProceedBsTerms.addEventListener("click", handleProceedSignupTerms);
  }

  // S-00-02 개별 스플래시 화면 버튼 연동 및 공통 고정 CTA 크로스페이드 버튼
  const btnSplashCta = document.getElementById("btnSplashCta");
  if (btnSplashCta) {
    btnSplashCta.addEventListener("click", () => {
      if (isSplashTransitioning) return;
      const track = document.getElementById("splashSliderTrack");
      const isSlide2 = track && track.classList.contains("slide-2");
      if (!isSlide2) {
        transitionSplash(1, 2);
      } else {
        if (!STATE.registrationId) {
          const saved = localStorage.getItem("haru_registration_id");
          if (saved) {
            STATE.registrationId = saved;
          } else {
            handleRegistrationExpired();
            return;
          }
        }
        showScreen("screenIdentityInput");
      }
    });
  }

  const btnSplashNext = document.getElementById("btnSplashNext");
  if (btnSplashNext) {
    btnSplashNext.addEventListener("click", () => {
      transitionSplash(1, 2);
    });
  }

  const btnSplashStart = document.getElementById("btnSplashStart");
  if (btnSplashStart) {
    btnSplashStart.addEventListener("click", () => {
      if (!STATE.registrationId) {
        const saved = localStorage.getItem("haru_registration_id");
        if (saved) {
          STATE.registrationId = saved;
        } else {
          handleRegistrationExpired();
          return;
        }
      }
      showScreen("screenIdentityInput");
    });
  }

  // S-00-02 스플래시 좌우 스와이프 제스처 연동 (splash01 & splash02)
  const splash01El = document.getElementById("screenSplash01");
  if (splash01El) {
    let touchStartX = 0;
    let touchStartY = 0;
    splash01El.addEventListener("touchstart", (e) => {
      if (e.touches && e.touches[0]) {
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
      }
    }, { passive: true });

    splash01El.addEventListener("touchend", (e) => {
      if (e.changedTouches && e.changedTouches[0]) {
        const diffX = e.changedTouches[0].clientX - touchStartX;
        const diffY = e.changedTouches[0].clientY - touchStartY;
        if (Math.abs(diffX) > Math.abs(diffY) && diffX < -40) {
          transitionSplash(1, 2);
        }
      }
    }, { passive: true });
  }

  const splash02El = document.getElementById("screenSplash02");
  if (splash02El) {
    let touchStartX = 0;
    let touchStartY = 0;
    splash02El.addEventListener("touchstart", (e) => {
      if (e.touches && e.touches[0]) {
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
      }
    }, { passive: true });

    splash02El.addEventListener("touchend", (e) => {
      if (e.changedTouches && e.changedTouches[0]) {
        const diffX = e.changedTouches[0].clientX - touchStartX;
        const diffY = e.changedTouches[0].clientY - touchStartY;
        if (Math.abs(diffX) > Math.abs(diffY) && diffX > 40) {
          transitionSplash(2, 1);
        }
      }
    }, { passive: true });
  }

  // 바텀시트 상단 스와이프 내리기 제스처 연동 (모달 상단 스와이프 시 닫기)
  document.querySelectorAll(".bottom-sheet").forEach(sheet => {
    initBottomSheetSwipe(sheet);
  });

  const btnBackTerms = document.getElementById("btnBackFromTerms");
  if (btnBackTerms) {
    btnBackTerms.addEventListener("click", () => {
      showScreen("screenIntro");
    });
  }

  // S-00-02 슬라이드 카드 캐러셀 인디케이터 연동
  const track = document.getElementById("slideCarouselTrack");
  const dot0 = document.getElementById("slideDot0");
  const dot1 = document.getElementById("slideDot1");
  if (track && dot0 && dot1) {
    track.addEventListener("scroll", () => {
      const scrollLeft = track.scrollLeft;
      const width = track.clientWidth || 1;
      const page = Math.round(scrollLeft / width);
      dot0.classList.toggle("active", page === 0);
      dot0.classList.toggle("pill", page === 0);
      dot0.classList.toggle("circle", page !== 0);
      dot1.classList.toggle("active", page >= 1);
      dot1.classList.toggle("pill", page >= 1);
      dot1.classList.toggle("circle", page < 1);
    });
    dot0.addEventListener("click", () => {
      track.scrollTo({ left: 0, behavior: "smooth" });
    });
    dot1.addEventListener("click", () => {
      track.scrollTo({ left: track.clientWidth, behavior: "smooth" });
    });
  }

  document.getElementById("sheetOverlay").addEventListener("click", () => {
    const modalTerms = document.getElementById("modalTermsDetail");
    if (modalTerms && (modalTerms.style.display === "flex" || modalTerms.classList.contains("active"))) {
      closeTermsModal();
      return;
    }
    hideSheet();
    hidePopup("popupExpired");
  });

  // S-00-02: 약관 동의 체크박스 인터랙션 및 상태 동기화
  const cbAll = document.getElementById("cbAgreeAll");
  const cbService = document.getElementById("cbTermService");
  const cbPrivacy = document.getElementById("cbTermPrivacy");
  const cbCheckup = document.getElementById("cbTermCheckup");
  const btnProceed = document.getElementById("btnProceedTerms");

  // 전체 동의 클릭 시
  const itemAgreeAll = document.getElementById("itemAgreeAll");
  if (itemAgreeAll) {
    itemAgreeAll.addEventListener("click", () => {
      const isAllChecked = cbAll && cbAll.classList.contains("checked");
      const nextState = !isAllChecked;

      if (cbAll) cbAll.classList.toggle("checked", nextState);
      if (cbService) cbService.classList.toggle("checked", nextState);
      if (cbPrivacy) cbPrivacy.classList.toggle("checked", nextState);
      if (cbCheckup) cbCheckup.classList.toggle("checked", nextState);

      updateCheckupTermsUI();
    });
  }

  // 개별 약관 클릭 시
  const itemTermService = document.getElementById("itemTermService");
  if (itemTermService) {
    itemTermService.addEventListener("click", () => {
      if (cbService) cbService.classList.toggle("checked");
      updateCheckupTermsUI();
    });
  }

  const itemTermPrivacy = document.getElementById("itemTermPrivacy");
  if (itemTermPrivacy) {
    itemTermPrivacy.addEventListener("click", () => {
      if (cbPrivacy) cbPrivacy.classList.toggle("checked");
      updateCheckupTermsUI();
    });
  }

  const itemTermCheckup = document.getElementById("itemTermCheckup");
  if (itemTermCheckup) {
    itemTermCheckup.addEventListener("click", () => {
      if (cbCheckup) cbCheckup.classList.toggle("checked");
      updateCheckupTermsUI();
    });
  }

  // 약관 상세 보기 버튼 (화살표 클릭 시 상세 모달 열기)
  const btnViewTermsService = document.getElementById("btnViewTermsService");
  if (btnViewTermsService) {
    btnViewTermsService.addEventListener("click", (e) => {
      e.stopPropagation();
      openTermsModal("service", "s00");
    });
  }

  const btnViewTermsPrivacy = document.getElementById("btnViewTermsPrivacy");
  if (btnViewTermsPrivacy) {
    btnViewTermsPrivacy.addEventListener("click", (e) => {
      e.stopPropagation();
      openTermsModal("privacy", "s00");
    });
  }

  const btnViewTermsCheckup = document.getElementById("btnViewTermsCheckup");
  if (btnViewTermsCheckup) {
    btnViewTermsCheckup.addEventListener("click", (e) => {
      e.stopPropagation();
      openTermsModal("checkup", "s00");
    });
  }

  const btnTermsBack = document.getElementById("btnTermsBack");
  if (btnTermsBack) {
    btnTermsBack.addEventListener("click", closeTermsModal);
  }
  const btnCloseTerms = document.getElementById("btnCloseTermsDetail");
  if (btnCloseTerms) {
    btnCloseTerms.addEventListener("click", handleConfirmTermsDetail);
  }

  // 3. 약관 동의 후 본인인증 정보 입력 화면 진행
  if (btnProceed) {
    btnProceed.addEventListener("click", handleProceedTerms);
  }

  // 4. 가입 이어하기 인터랙션
  const btnResumeProceed = document.getElementById("btnResumeProceed");
  if (btnResumeProceed) {
    btnResumeProceed.addEventListener("click", () => {
      const nextScreen = STATE.resumeNextScreen || "screenIdentityInput";
      logDev(`▶️ 가입 이어하기 클릭 → ${nextScreen}으로 이동`);
      showScreen(nextScreen);
    });
  }

  const btnResumeRestart = document.getElementById("btnResumeRestart");
  if (btnResumeRestart) {
    btnResumeRestart.addEventListener("click", async () => {
      if (STATE.registrationId) {
        try {
          await fetch(`/api/registration/${STATE.registrationId}/cancel`, { method: "POST" });
        } catch (e) {}
      }
      localStorage.removeItem("haru_registration_id");
      sessionStorage.removeItem("haru_checkup_retrieving");
      sessionStorage.removeItem("haru_checkup_reg_id");
      STATE.registrationId = null;
      showToast("가입 정보를 초기화했습니다. 처음부터 다시 진행해 주세요.");
      showScreen("screenIntro");
      logDev("🗑️ 가입 진행 계정 취소 및 처음부터 다시 시작");
    });
  }

  // 5. 미성년자 화면에서 처음으로
  document.getElementById("btnMinorBack").addEventListener("click", () => {
    showScreen("screenIntro");
  });

  // 6. 통신사 바텀시트
  let confirmedTelecom = null;
  let tempSelectedTelecom = null;

  function updateTelecomSheetUI() {
    const items = document.querySelectorAll(".telecom-sheet-item");
    const btnConfirm = document.getElementById("btnConfirmTelecom");
    items.forEach(item => {
      const val = item.getAttribute("data-telecom-val");
      if (tempSelectedTelecom && val === tempSelectedTelecom.val) {
        item.classList.add("selected");
      } else {
        item.classList.remove("selected");
      }
    });

    if (btnConfirm) {
      btnConfirm.disabled = !tempSelectedTelecom;
    }
  }

  const btnOpenTelecom = document.getElementById("btnOpenTelecomSheet");
  if (btnOpenTelecom) {
    btnOpenTelecom.addEventListener("click", () => {
      // 바텀시트를 열 때 이전 확정 선택값으로 임시 선택 상태 복원
      tempSelectedTelecom = confirmedTelecom ? { ...confirmedTelecom } : null;
      updateTelecomSheetUI();
      showSheet("sheetTelecom");
    });
  }

  // 통신사 항목 클릭 시 단일 선택 및 하단 버튼 활성화
  document.querySelectorAll(".telecom-sheet-item").forEach(item => {
    item.addEventListener("click", () => {
      const val = item.getAttribute("data-telecom-val");
      const name = item.getAttribute("data-telecom-name");
      tempSelectedTelecom = { val, name };
      updateTelecomSheetUI();
    });
  });

  // '동의하고 계속하기' 버튼 클릭 시 통신사 선택 확정 및 바텀시트 닫기
  const btnConfirmTelecom = document.getElementById("btnConfirmTelecom");
  if (btnConfirmTelecom) {
    btnConfirmTelecom.addEventListener("click", () => {
      if (!tempSelectedTelecom) return;
      confirmedTelecom = { ...tempSelectedTelecom };
      document.getElementById("inputTelecom").value = confirmedTelecom.val;
      const textSpan = document.getElementById("selectedTelecomText");
      if (textSpan) {
        textSpan.innerText = confirmedTelecom.name;
        textSpan.classList.remove("placeholder");
      }
      STATE.telecom = confirmedTelecom.val;
      hideSheet();
    });
  }

  // 7. 인증 수단 토글 (카카오톡 / 네이버)
  const pillKakao = document.getElementById("pillKakaoAuth");
  const pillNaver = document.getElementById("pillNaverAuth");
  if (pillKakao) {
    pillKakao.addEventListener("click", () => {
      STATE.loginTypeLevel = "1";
      pillKakao.classList.add("selected");
      if (pillNaver) pillNaver.classList.remove("selected");
    });
  }

  if (pillNaver) {
    pillNaver.addEventListener("click", () => {
      STATE.loginTypeLevel = "6";
      pillNaver.classList.add("selected");
      if (pillKakao) pillKakao.classList.remove("selected");
    });
  }

  // S-01-01 상단 헤더 뒤로가기 버튼
  const btnBackFromIdentity = document.getElementById("btnBackFromIdentity");
  if (btnBackFromIdentity) {
    btnBackFromIdentity.addEventListener("click", () => {
      if (STATE.userId) {
        const host = window.location.hostname || "localhost";
        window.location.href = window.HARU_SUMMARY_URL || `http://${host}:3000/summary`;
        return;
      }
      showScreen("screenSplash02");
    });
  }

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

  // 10. S-01-03 화면 내 액션
  const btnCancelAuthWaiting = document.getElementById("btnCancelAuthWaiting");
  if (btnCancelAuthWaiting) {
    btnCancelAuthWaiting.addEventListener("click", () => {
      showScreen("screenIdentityInput");
    });
  }


  const btnResendFirstAuth = document.getElementById("btnResendFirstAuth");
  if (btnResendFirstAuth) {
    btnResendFirstAuth.addEventListener("click", async () => {
      if (STATE.isSubmitting) return;
      if (!STATE.registrationId) {
        showScreen("screenIdentityInput");
        return;
      }

      const telecom = document.getElementById("inputTelecom")?.value || "0";
      const phoneNoRaw = document.getElementById("inputPhoneNo")?.value || "";
      const cleanPhoneNo = phoneNoRaw.replace(/[^0-9]/g, "");

      STATE.isSubmitting = true;
      btnResendFirstAuth.disabled = true;
      btnResendFirstAuth.style.opacity = "0.6";

      try {
        logDev(`🔄 [재요청] CANDiY 1차 인증 재요청: loginType=${STATE.loginTypeLevel}`);
        const res = await fetch(`/api/registration/${STATE.registrationId}/candiy/first-request`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            login_type: STATE.loginTypeLevel,
            telecom: telecom,
            phone_no: cleanPhoneNo || undefined
          })
        });
        const data = await res.json();
        if (data.success && data.expires_at) {
          startAuthTimer(data.expires_at);
          showToast("인증 요청을 다시 보냈어요.");
          logDev(`📱 1차 재요청 성공 (새 유효시간 시작: ~${new Date(data.expires_at).toLocaleTimeString()})`);
        } else {
          alert(data.error_message || "인증 요청을 다시 보내지 못했습니다.");
        }
      } catch (err) {
        alert("재요청 중 오류가 발생했습니다: " + err.message);
      } finally {
        STATE.isSubmitting = false;
        btnResendFirstAuth.disabled = false;
        btnResendFirstAuth.style.opacity = "1";
      }
    });
  }

  document.getElementById("btnChangeAuthMethod").addEventListener("click", () => {
    showScreen("screenIdentityInput");
  });

  // 11. 만료 팝업 '다시 요청하기'
  document.getElementById("btnPopupRestartAuth").addEventListener("click", () => {
    hidePopup("popupExpired");
    showScreen("screenIdentityInput");
  });

  const btnPopupRestartReg = document.getElementById("btnPopupRestartRegistration");
  if (btnPopupRestartReg) {
    btnPopupRestartReg.addEventListener("click", () => {
      hidePopup("popupRegistrationExpired");
      showScreen("screenIntro");
    });
  }

  const btnBackToHome = document.getElementById("btnBackToHome");
  if (btnBackToHome) {
    btnBackToHome.addEventListener("click", () => {
      showScreen("screenIntro");
    });
  }

  // 11. 결과 화면들 CTA
  document.getElementById("btnViewDashboard").addEventListener("click", () => {
    const host = window.location.hostname || "localhost";
    window.location.href = window.HARU_SUMMARY_URL || `http://${host}:3000/summary`;
  });

  document.getElementById("btnRetryFetch").addEventListener("click", () => {
    showScreen("screenAuthWaiting");
  });

  document.getElementById("btnRetrySave").addEventListener("click", handleRetrySave);

  document.getElementById("btnAskAiRuru").addEventListener("click", () => {
    showToast("일반 건강 상담 챗봇 루루가 준비 중입니다. 검진결과가 없어도 일반 건강 질문을 하실 수 있습니다.");
  });

  document.getElementById("btnRetryEmptyFetch").addEventListener("click", async () => {
    logDev("🔄 [검진 결과 다시 불러오기] 클릭 -> 재연동 세션 준비 및 본인인증 화면 진입");
    await relinkCheckupForCurrentUser();
  });

  // 12. 우측 테스트 케이스 목록 클릭 핸들러 바인딩
  document.querySelectorAll("[data-test-case]").forEach(el => {
    el.addEventListener("click", (e) => {
      // 만약 sub-case 버튼을 눌렀다면 이벤트 버블링으로 부모가 처리하지 않도록 방지
      if (e.target.closest("[data-sub-case]")) return;
      const testCase = el.getAttribute("data-test-case");
      const title = el.querySelector(".case-title") ? el.querySelector(".case-title").innerText : el.innerText;
      setSelectedCaseDisplay(title, el);
      triggerDevTestCase(testCase);
    });
  });

  // 복합 케이스 서브 버튼들 (외부 인증 대기/미완료/만료)
  document.querySelectorAll("[data-sub-case]").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const parentCase = btn.closest("[data-test-case]");
      const testCase = parentCase ? parentCase.getAttribute("data-test-case") : "auth_waiting";
      const subCase = btn.getAttribute("data-sub-case");
      const mainTitle = parentCase?.querySelector(".case-title")?.innerText || "외부 인증";
      setSelectedCaseDisplay(`${mainTitle} - ${btn.innerText}`, btn);
      triggerDevTestCase(testCase, subCase);
    });
  });
}

async function relinkCheckupForCurrentUser() {
  let userId = null;
  try {
    const meRes = await fetch("/api/auth/me", { credentials: "same-origin" });
    const meData = await meRes.json();
    if (meData.authenticated && meData.user) {
      userId = meData.user.user_id;
      STATE.userId = userId;
      localStorage.setItem("haru_user_id", userId);
    }
  } catch (e) {}

  if (userId) {
    try {
      const res = await fetch(`/api/user/${userId}/relink`, { method: "POST" });
      const data = await res.json();
      if (data.success && data.registration_id) {
        STATE.registrationId = data.registration_id;
        localStorage.setItem("haru_registration_id", data.registration_id);
        logDev(`🔑 재연동 세션 발급 완료 (${data.registration_id}) -> 본인인증 입력 화면 이동`);
        showScreen("screenIdentityInput");
        return;
      }
    } catch (e) {
      logDev("재연동 세션 발급 실패: " + e.message);
    }
  }

  // userId가 없거나 재연동 세션 발급 실패 시 안내 후 인트로로 이동하여 신규 가입/로그인 유도
  showToast("세션이 만료되었거나 로그인 정보가 없습니다. 다시 로그인해 주세요.");
  showScreen("screenIntro");
}

let currentTermsContext = {
  type: null,
  source: null
};

function resetTermsScroll() {
  const scrollBody = document.getElementById("termsScrollBody");
  if (scrollBody) {
    scrollBody.scrollTop = 0;
    scrollBody.scrollLeft = 0;
    if (typeof scrollBody.scrollTo === "function") {
      try {
        scrollBody.scrollTo({ top: 0, left: 0, behavior: "instant" });
      } catch (e) {
        scrollBody.scrollTo(0, 0);
      }
    }
  }
  const modal = document.getElementById("modalTermsDetail");
  if (modal) {
    modal.scrollTop = 0;
  }
  document.querySelectorAll(".terms-table-wrapper").forEach(wrapper => {
    wrapper.scrollLeft = 0;
  });
}

function openTermsModal(type, source = "s00") {
  currentTermsContext = { type, source };
  const modal = document.getElementById("modalTermsDetail");
  const titleEl = document.getElementById("termsDetailTitle");
  const dateEl = document.getElementById("termsDetailDate");
  const contentEl = document.getElementById("termsDetailContent");

  const term = TERMS_DATA[type] || TERMS_DATA.service;
  if (titleEl) titleEl.textContent = term.title;
  if (dateEl) dateEl.textContent = term.date;
  if (contentEl) contentEl.innerHTML = term.content;

  if (modal) {
    modal.classList.add("active");
    modal.style.display = "flex";
  }

  // 화면 표시 즉시 스크롤 컨테이너 최상단(0) 동기 초기화
  resetTermsScroll();

  // 브라우저 렌더링 프레임 직전 재확인하여 잔여 스크롤 복원 차단
  requestAnimationFrame(() => {
    resetTermsScroll();
  });
}

function handleConfirmTermsDetail() {
  if (currentTermsContext.source === "bs") {
    if (currentTermsContext.type === "service") {
      const cb = document.getElementById("cbBsTermService");
      if (cb) cb.classList.add("checked");
    } else if (currentTermsContext.type === "ai_chatbot") {
      const cb = document.getElementById("cbBsTermChatbot");
      if (cb) cb.classList.add("checked");
    } else if (currentTermsContext.type === "privacy") {
      const cb = document.getElementById("cbBsTermPrivacy");
      if (cb) cb.classList.add("checked");
    } else if (currentTermsContext.type === "checkup") {
      const cb = document.getElementById("cbBsTermCheckup");
      if (cb) cb.classList.add("checked");
    }
    updateSignupTermsButtonState();
  } else if (currentTermsContext.source === "s00") {
    if (currentTermsContext.type === "service") {
      const cb = document.getElementById("cbTermService");
      const text = document.getElementById("textTermService");
      if (cb) cb.classList.add("checked");
      if (text) text.classList.add("checked");
    } else if (currentTermsContext.type === "privacy") {
      const cb = document.getElementById("cbTermPrivacy");
      const text = document.getElementById("textTermPrivacy");
      if (cb) cb.classList.add("checked");
      if (text) text.classList.add("checked");
    } else if (currentTermsContext.type === "checkup") {
      const cb = document.getElementById("cbTermCheckup");
      const text = document.getElementById("textTermCheckup");
      if (cb) cb.classList.add("checked");
      if (text) text.classList.add("checked");
    }
    updateCheckupTermsUI();
  }
  closeTermsModal();
}

function closeTermsModal() {
  resetTermsScroll();
  const modal = document.getElementById("modalTermsDetail");
  if (modal) {
    modal.classList.remove("active");
    modal.style.display = "none";
  }
}

// ---------------- S-00-02 개별 스플래시 화면 제어 및 부드러운 좌우 슬라이드 전환 ----------------
let isSplashTransitioning = false;

function transitionSplash(fromSlide, toSlide) {
  if (isSplashTransitioning) return;
  const track = document.getElementById("splashSliderTrack");
  const splashContainer = document.getElementById("screenSplashContainer");
  if (!track || !splashContainer) return;

  isSplashTransitioning = true;
  if (!splashContainer.classList.contains("active")) {
    splashContainer.classList.add("active");
  }
  const deviceContainer = document.querySelector(".mobile-device-container");
  if (deviceContainer) {
    deviceContainer.classList.add("splash-active");
  }
  const appViewport = document.getElementById("appViewport");
  if (appViewport) {
    appViewport.classList.add("splash-active");
    appViewport.scrollTop = 0;
  }

  const splashCta = document.getElementById("splashBottomCta");

  if (fromSlide === 1 && toSlide === 2) {
    // S-00-02_splash01이 왼쪽으로 밀려 나가고, S-00-02_splash02가 오른쪽에서 자연스럽게 들어옴
    track.classList.add("slide-2");
    if (splashCta) splashCta.classList.add("is-slide-2");
    STATE.currentScreen = "screenSplash02";
    updateCurrentScreenDisplay("screenSplash02");
  } else if (fromSlide === 2 && toSlide === 1) {
    // S-00-02_splash02가 오른쪽으로 밀려 나가고, S-00-02_splash01이 왼쪽에서 자연스럽게 들어옴
    track.classList.remove("slide-2");
    if (splashCta) splashCta.classList.remove("is-slide-2");
    STATE.currentScreen = "screenSplash01";
    updateCurrentScreenDisplay("screenSplash01");
  } else {
    if (toSlide === 2) {
      track.classList.add("slide-2");
      if (splashCta) splashCta.classList.add("is-slide-2");
      STATE.currentScreen = "screenSplash02";
      updateCurrentScreenDisplay("screenSplash02");
    } else {
      track.classList.remove("slide-2");
      if (splashCta) splashCta.classList.remove("is-slide-2");
      STATE.currentScreen = "screenSplash01";
      updateCurrentScreenDisplay("screenSplash01");
    }
  }

  setTimeout(() => {
    isSplashTransitioning = false;
  }, 320);
}

function setSplashSlide(slideNum, animated = true) {
  const track = document.getElementById("splashSliderTrack");
  const splashContainer = document.getElementById("screenSplashContainer");
  if (splashContainer && !splashContainer.classList.contains("active")) {
    showScreen(slideNum === 2 ? "screenSplash02" : "screenSplash01");
    return;
  }
  if (animated) {
    transitionSplash(slideNum === 2 ? 1 : 2, slideNum);
  } else {
    if (track) {
      const splashCta = document.getElementById("splashBottomCta");
      if (slideNum === 2) {
        track.classList.add("slide-2");
        if (splashCta) splashCta.classList.add("is-slide-2");
      } else {
        track.classList.remove("slide-2");
        if (splashCta) splashCta.classList.remove("is-slide-2");
      }
    }
    const screenId = slideNum === 2 ? "screenSplash02" : "screenSplash01";
    STATE.currentScreen = screenId;
    updateCurrentScreenDisplay(screenId);
  }
}

// ---------------- S-00-01 BS: 회원가입 약관 동의 인터랙션 & 핸들러 ----------------
function openSignupTermsSheet() {
  resetSignupTermsSheet();
  showSheet("sheetSignupTerms");
}

function resetSignupTermsSheet() {
  const cbAll = document.getElementById("cbBsAgreeAll");
  const cbService = document.getElementById("cbBsTermService");
  const cbChatbot = document.getElementById("cbBsTermChatbot");
  const cbPrivacy = document.getElementById("cbBsTermPrivacy");
  const cbCheckup = document.getElementById("cbBsTermCheckup");

  if (cbAll) cbAll.classList.remove("checked");
  if (cbService) cbService.classList.remove("checked");
  if (cbChatbot) cbChatbot.classList.remove("checked");
  if (cbPrivacy) cbPrivacy.classList.remove("checked");
  if (cbCheckup) cbCheckup.classList.remove("checked");
  updateSignupTermsButtonState();
}

function updateSignupTermsButtonState() {
  const cbAll = document.getElementById("cbBsAgreeAll");
  const cbService = document.getElementById("cbBsTermService");
  const cbChatbot = document.getElementById("cbBsTermChatbot");
  const cbPrivacy = document.getElementById("cbBsTermPrivacy");
  const cbCheckup = document.getElementById("cbBsTermCheckup");
  const btnProceed = document.getElementById("btnProceedBsTerms");

  const rowService = document.getElementById("rowBsTermService");
  const textService = document.getElementById("textBsTermService");
  const rowChatbot = document.getElementById("rowBsTermChatbot");
  const textChatbot = document.getElementById("textBsTermChatbot");
  const rowPrivacy = document.getElementById("rowBsTermPrivacy");
  const textPrivacy = document.getElementById("textBsTermPrivacy");
  const rowCheckup = document.getElementById("rowBsTermCheckup");
  const textCheckup = document.getElementById("textBsTermCheckup");

  const serviceChecked = cbService ? cbService.classList.contains("checked") : false;
  const chatbotChecked = cbChatbot ? cbChatbot.classList.contains("checked") : false;
  const privacyChecked = cbPrivacy ? cbPrivacy.classList.contains("checked") : false;
  const checkupChecked = cbCheckup ? cbCheckup.classList.contains("checked") : false;

  // 개별 항목의 checked 상태 토글 (미동의 시 컬러 #4A4F52 -> 동의 시 #191F28)
  if (rowService) rowService.classList.toggle("checked", serviceChecked);
  if (textService) textService.classList.toggle("checked", serviceChecked);
  if (rowChatbot) rowChatbot.classList.toggle("checked", chatbotChecked);
  if (textChatbot) textChatbot.classList.toggle("checked", chatbotChecked);
  if (rowPrivacy) rowPrivacy.classList.toggle("checked", privacyChecked);
  if (textPrivacy) textPrivacy.classList.toggle("checked", privacyChecked);
  if (rowCheckup) rowCheckup.classList.toggle("checked", checkupChecked);
  if (textCheckup) textCheckup.classList.toggle("checked", checkupChecked);

  const allChecked = serviceChecked && chatbotChecked && privacyChecked && checkupChecked;

  // 4개 개별 항목을 모두 선택했을 때 전체 동의를 선택 상태로 자동 표시
  if (cbAll) {
    cbAll.classList.toggle("checked", allChecked);
  }

  // 4개 필수 항목에 모두 동의하기 전에는 비활성화, 모두 동의하면 활성화
  if (btnProceed) {
    btnProceed.disabled = !allChecked;
    btnProceed.classList.toggle("disabled", !allChecked);
  }
}

function updateCheckupTermsUI() {
  const cbAll = document.getElementById("cbAgreeAll");
  const cbService = document.getElementById("cbTermService");
  const cbPrivacy = document.getElementById("cbTermPrivacy");
  const cbCheckup = document.getElementById("cbTermCheckup");
  const textService = document.getElementById("textTermService");
  const textPrivacy = document.getElementById("textTermPrivacy");
  const textCheckup = document.getElementById("textTermCheckup");
  const btnProceed = document.getElementById("btnProceedTerms");

  const isService = cbService && cbService.classList.contains("checked");
  const isPrivacy = cbPrivacy && cbPrivacy.classList.contains("checked");
  const isCheckup = cbCheckup && cbCheckup.classList.contains("checked");

  if (textService) textService.classList.toggle("checked", isService);
  if (textPrivacy) textPrivacy.classList.toggle("checked", isPrivacy);
  if (textCheckup) textCheckup.classList.toggle("checked", isCheckup);

  const allChecked = isService && isPrivacy && isCheckup;
  if (cbAll) cbAll.classList.toggle("checked", allChecked);

  if (btnProceed) {
    if (allChecked) {
      btnProceed.disabled = false;
      btnProceed.classList.remove("disabled");
    } else {
      btnProceed.disabled = true;
      btnProceed.classList.add("disabled");
    }
  }
}

// ---------------- 바텀시트 상단 스와이프 제스처 (Swipe Down to Dismiss) ----------------
function initBottomSheetSwipe(sheetElement) {
  if (!sheetElement) return;

  let startY = 0;
  let currentY = 0;
  let startX = 0;
  let isDragging = false;
  let startTime = 0;

  const overlay = document.getElementById("sheetOverlay");

  function getClientY(e) {
    return e.touches ? e.touches[0].clientY : e.clientY;
  }

  function getClientX(e) {
    return e.touches ? e.touches[0].clientX : e.clientX;
  }

  function onStart(e) {
    // 버튼, 체크박스 박스, 체크 항목, 화살표 버튼, 입력칸 등 인터랙티브 요소는 드래그 대상 제외
    if (
      e.target.closest("button") ||
      e.target.closest(".bs-agree-all-box") ||
      e.target.closest(".bs-term-item") ||
      e.target.closest(".bs-term-arrow") ||
      e.target.closest("input") ||
      e.target.closest("select") ||
      e.target.closest(".telecom-item")
    ) {
      return;
    }

    const clientY = getClientY(e);
    const clientX = getClientX(e);
    const rect = sheetElement.getBoundingClientRect();
    const offsetY = clientY - rect.top;

    // 모달 상단 영역(핸들 바 존 또는 상단 헤더 180px 이내) 터치/클릭 시 동작
    const handleZone = sheetElement.querySelector(".sheet-handle-zone, .sheet-handle");
    const isOverHandle = handleZone && handleZone.contains(e.target);
    const isTopHeaderArea = offsetY >= 0 && offsetY <= 180;

    if (!isOverHandle && !isTopHeaderArea) {
      return;
    }

    isDragging = true;
    startY = clientY;
    currentY = startY;
    startX = clientX;
    startTime = Date.now();

    sheetElement.style.transition = "none";
    if (overlay) overlay.style.transition = "none";
  }

  function onMove(e) {
    if (!isDragging) return;
    const clientY = getClientY(e);
    const clientX = getClientX(e);

    const deltaY = clientY - startY;
    const deltaX = Math.abs(clientX - startX);

    // 수평 이동이 더 크면 드래그 취소
    if (deltaY < 5 && deltaX > 15) {
      isDragging = false;
      return;
    }

    currentY = clientY;

    if (deltaY > 0) {
      if (e.cancelable) e.preventDefault();
      sheetElement.style.transform = `translateY(${deltaY}px)`;
      if (overlay) {
        const progress = Math.min(1, deltaY / 260);
        overlay.style.opacity = (1 - progress * 0.7).toFixed(2);
      }
    } else {
      // 위쪽 드래그 시 약간의 탄성 저항
      const resistance = Math.max(-15, deltaY * 0.15);
      sheetElement.style.transform = `translateY(${resistance}px)`;
    }
  }

  function onEnd(e) {
    if (!isDragging) return;
    isDragging = false;

    const deltaY = currentY - startY;
    const elapsed = Math.max(1, Date.now() - startTime);
    const velocity = deltaY / elapsed; // px/ms

    // 65px 이상 아래로 내렸거나 빠른 속도(velocity > 0.3)로 스와이프했을 때 모달 내리기
    if (deltaY > 65 || (deltaY > 20 && velocity > 0.3)) {
      sheetElement.style.transition = "transform 0.22s cubic-bezier(0.16, 1, 0.3, 1)";
      sheetElement.style.transform = "translateY(100%)";
      if (overlay) {
        overlay.style.transition = "opacity 0.22s ease";
        overlay.style.opacity = "0";
      }
      setTimeout(() => {
        hideSheet();
        sheetElement.style.transform = "";
        sheetElement.style.transition = "";
        if (overlay) {
          overlay.style.opacity = "";
          overlay.style.transition = "";
        }
      }, 220);
    } else {
      // 원래 위치로 복원 (Snap back)
      sheetElement.style.transition = "transform 0.2s cubic-bezier(0.16, 1, 0.3, 1)";
      sheetElement.style.transform = "translateY(0)";
      if (overlay) {
        overlay.style.transition = "opacity 0.2s ease";
        overlay.style.opacity = "1";
      }
      setTimeout(() => {
        sheetElement.style.transform = "";
        sheetElement.style.transition = "";
        if (overlay) {
          overlay.style.opacity = "";
          overlay.style.transition = "";
        }
      }, 200);
    }
  }

  // 모바일 터치 이벤트
  sheetElement.addEventListener("touchstart", onStart, { passive: false });
  window.addEventListener("touchmove", onMove, { passive: false });
  window.addEventListener("touchend", onEnd);
  window.addEventListener("touchcancel", onEnd);

  // 데스크톱 마우스 드래그 이벤트 (로컬 테스트 및 데스크톱 지원)
  sheetElement.addEventListener("mousedown", onStart);
  window.addEventListener("mousemove", onMove);
  window.addEventListener("mouseup", onEnd);
}

async function handleProceedSignupTerms() {
  const cbService = document.getElementById("cbBsTermService");
  const cbChatbot = document.getElementById("cbBsTermChatbot");
  const cbPrivacy = document.getElementById("cbBsTermPrivacy");
  const cbCheckup = document.getElementById("cbBsTermCheckup");

  const serviceChecked = cbService ? cbService.classList.contains("checked") : false;
  const chatbotChecked = cbChatbot ? cbChatbot.classList.contains("checked") : false;
  const privacyChecked = cbPrivacy ? cbPrivacy.classList.contains("checked") : false;
  const checkupChecked = cbCheckup ? cbCheckup.classList.contains("checked") : false;

  if (!serviceChecked || !chatbotChecked || !privacyChecked || !checkupChecked) {
    alert("모든 필수 약관에 동의해 주세요.");
    return;
  }

  hideSheet();

  // 회원가입 및 검진 연동 필수 약관 4개 전체 동의 저장
  const agreements = [
    { type: "SERVICE_TERMS", version: "2026.12.01", agreed_at: new Date().toISOString() },
    { type: "AI_CHATBOT_PRIVACY", version: "2026.12.01", agreed_at: new Date().toISOString() },
    { type: "PRIVACY_POLICY", version: "2026.12.01", agreed_at: new Date().toISOString() },
    { type: "CHECKUP_COLLECTION", version: "2026.12.01", agreed_at: new Date().toISOString() }
  ];

  logDev(`소셜 가입 4개 필수 약관 동의 완료 및 로그인 요청: provider=${STATE.socialProvider}, uid=${STATE.socialUid}`);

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
      logDev(`✅ 기존 정상 회원 확인 (${data.user.user_id})`);
      STATE.userId = data.user.user_id;
      localStorage.setItem("haru_user_id", data.user.user_id);

      if (data.has_checkup_data && data.checkup_record) {
        const host = window.location.hostname || "localhost";
        window.location.href = window.HARU_SUMMARY_URL || `http://${host}:3000/summary`;
      } else if (data.is_empty_result === true) {
        showScreen("screenResultEmpty");
      } else {
        // 미연동 회원
        showToast("검진 결과 연동이 필요합니다. 본인인증을 진행해 주세요.");
        relinkCheckupForCurrentUser();
      }
    } else if (data.action === "RESUME_PENDING") {
      logDev(`🔄 유효한 12시간 가입 진행 계정 감지 (${data.registration_id}) → S-00-08 가입 이어하기 화면으로 이동`);
      STATE.registrationId = data.registration_id;
      localStorage.setItem("haru_registration_id", data.registration_id);
      renderResumeScreen(data.pending_data || data);
      showScreen("screenResume");
    } else {
      logDev(`🆕 신규 가입 진행 계정 생성 완료 (${data.registration_id}) → S-00-02 스플래시 화면으로 이동`);
      STATE.registrationId = data.registration_id;
      localStorage.setItem("haru_registration_id", data.registration_id);
      showScreen("screenSplash01");
    }
  } catch (err) {
    alert("서버 연결 실패: " + err.message);
  }
}

function initCheckupTermsScreen() {
  // S-00-02 진입 시 모든 약관 기본 미동의 상태
  const cbService = document.getElementById("cbTermService");
  const textService = document.getElementById("textTermService");
  if (cbService) cbService.classList.remove("checked");
  if (textService) textService.classList.remove("checked");

  const cbPrivacy = document.getElementById("cbTermPrivacy");
  const textPrivacy = document.getElementById("textTermPrivacy");
  if (cbPrivacy) cbPrivacy.classList.remove("checked");
  if (textPrivacy) textPrivacy.classList.remove("checked");

  const cbCheckup = document.getElementById("cbTermCheckup");
  const textCheckup = document.getElementById("textTermCheckup");
  if (cbCheckup) cbCheckup.classList.remove("checked");
  if (textCheckup) textCheckup.classList.remove("checked");

  const cbAll = document.getElementById("cbAgreeAll");
  if (cbAll) cbAll.classList.remove("checked");

  updateCheckupTermsUI();

  // 캐러셀 스크롤 및 닷 초기화
  const track = document.getElementById("slideCarouselTrack");
  if (track) track.scrollTo({ left: 0 });
  const dot0 = document.getElementById("slideDot0");
  const dot1 = document.getElementById("slideDot1");
  if (dot0) {
    dot0.classList.add("active", "pill");
    dot0.classList.remove("circle");
  }
  if (dot1) {
    dot1.classList.remove("active", "pill");
    dot1.classList.add("circle");
  }
}

// ---------------- S-00-02 검진 결과 연동 약관 동의 및 S-01-02 전환 ----------------
async function handleProceedTerms() {
  const cbService = document.getElementById("cbTermService");
  const cbPrivacy = document.getElementById("cbTermPrivacy");
  const cbCheckup = document.getElementById("cbTermCheckup");

  const reqService = cbService && cbService.classList.contains("checked");
  const reqPrivacy = cbPrivacy && cbPrivacy.classList.contains("checked");
  const reqCheckup = cbCheckup && cbCheckup.classList.contains("checked");

  if (!reqService || !reqPrivacy || !reqCheckup) {
    alert("모든 필수 약관에 동의해 주세요.");
    return;
  }

  // S-00-01 BS에서 이미 동의한 서비스 이용약관은 중복 저장하지 않고 유지하며,
  // 추가 필수 약관(개인정보 처리 안내, 건강검진 정보 수집·이용) 서버 반영
  const additionalAgreements = [
    { type: "PRIVACY_POLICY", version: "2026.12.01", agreed_at: new Date().toISOString() },
    { type: "CHECKUP_COLLECTION", version: "2026.12.01", agreed_at: new Date().toISOString() }
  ];

  if (STATE.registrationId) {
    try {
      const response = await fetch(`/api/registration/${STATE.registrationId}/agreements`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agreements: additionalAgreements })
      });
      const agData = await response.json();
      if (!response.ok || !agData.success) {
        if (agData.error_code === "REGISTRATION_EXPIRED" || agData.error_message?.includes("만료")) {
          handleRegistrationExpired();
          return;
        }
        throw new Error(agData.error_message || "동의 내용을 저장하지 못했습니다.");
      }
      logDev(`✅ 검진 연동 필수 약관 동의 반영 완료 (${STATE.registrationId})`);
    } catch (err) {
      alert("약관 동의 저장에 실패했습니다. 다시 시도해 주세요.");
      return;
    }
  }

  logDev(`👉 S-01-02 본인인증 정보 입력 화면으로 이동`);
  showScreen("screenIdentityInput");
}

// ---------------- 1차 간편인증 및 별도 본인확인 ----------------
async function handleFirstAuthSubmit(e) {
  e.preventDefault();
  if (STATE.isSubmitting) return;

  const legalName = document.getElementById("inputLegalName").value.trim();
  const birthdateRaw = document.getElementById("inputBirthdate").value.trim();
  const phoneNoRaw = document.getElementById("inputPhoneNo").value.trim();
  const telecom = document.getElementById("inputTelecom").value;

  if (!legalName || !birthdateRaw || !phoneNoRaw) {
    alert("이름, 생년월일, 휴대전화번호를 모두 입력해 주세요.");
    return;
  }

  if (telecom === "" || telecom === null || telecom === undefined) {
    alert("통신사를 선택해 주세요.");
    return;
  }

  // 생년월일 검증: 구분자(점, 하이픈 등) 제거한 8자리 숫자 기준 실제 날짜 검증
  const cleanBirthdate = birthdateRaw.replace(/[^0-9]/g, "");
  if (cleanBirthdate.length !== 8) {
    alert("생년월일 8자리를 입력해 주세요. (예: 19980101 또는 1998.01.01)");
    return;
  }

  const birthYear = parseInt(cleanBirthdate.substring(0, 4), 10);
  const birthMonth = parseInt(cleanBirthdate.substring(4, 6), 10);
  const birthDay = parseInt(cleanBirthdate.substring(6, 8), 10);
  const currentYear = new Date().getFullYear();
  const checkDate = new Date(birthYear, birthMonth - 1, birthDay);

  if (
    birthYear < 1900 ||
    birthYear > currentYear ||
    birthMonth < 1 ||
    birthMonth > 12 ||
    birthDay < 1 ||
    birthDay > 31 ||
    checkDate.getFullYear() !== birthYear ||
    checkDate.getMonth() !== birthMonth - 1 ||
    checkDate.getDate() !== birthDay
  ) {
    alert("올바른 생년월일 날짜를 입력해 주세요.");
    return;
  }

  // 휴대폰 번호 검증: 구분자(하이픈, 공백 등) 제거한 숫자 기준 검증 (10~11자리)
  const cleanPhoneNo = phoneNoRaw.replace(/[^0-9]/g, "");
  if (!/^01[016789]\d{7,8}$/.test(cleanPhoneNo)) {
    alert("올바른 휴대폰 번호를 입력해 주세요. (예: 01012345678 또는 010-1234-5678)");
    return;
  }

  STATE.isSubmitting = true;
  document.getElementById("btnSubmitFirstAuth").disabled = true;
  document.getElementById("spinnerFirstAuth").style.display = "block";
  document.getElementById("btnSubmitFirstAuthText").innerText = "본인확인 중...";

  try {
    if (!STATE.registrationId) {
      const saved = localStorage.getItem("haru_registration_id");
      if (saved) {
        STATE.registrationId = saved;
      } else {
        handleRegistrationExpired();
        return;
      }
    }

    // 1단계: 별도 본인확인 및 만 19세 성인 판정
    logDev("[1단계] 별도 본인확인 및 만 19세 성인 검증 요청");
    const verifyRes = await fetch(`/api/registration/${STATE.registrationId}/verify-identity`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        legal_name: legalName,
        birthdate: cleanBirthdate,
        phone_no: cleanPhoneNo,
        telecom: telecom,
        scenario: STATE.mockScenario
      })
    });
    const verifyData = await verifyRes.json();

    if (!verifyData.success) {
      if (verifyData.error_code === "REGISTRATION_EXPIRED" || 
          verifyData.error_message?.includes("만료") || 
          verifyData.error_message?.includes("유효시간") ||
          verifyData.error_message?.includes("유효하지 않")) {
        handleRegistrationExpired();
        return;
      }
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
        phone_no: cleanPhoneNo
      })
    });
    const firstData = await firstRes.json();

    if (!firstData.success) {
      if (firstData.error_code === "REGISTRATION_EXPIRED" || 
          firstData.error_message?.includes("만료") || 
          firstData.error_message?.includes("유효시간") ||
          firstData.error_message?.includes("유효하지 않")) {
        handleRegistrationExpired();
        return;
      }
      alert(firstData.error_message || "CANDiY 1차 인증 요청에 실패했습니다.");
      return;
    }

    // 1차 성공 -> 화면 세팅 및 4분 30초 타이머 시작
    const providerName = STATE.loginTypeLevel === "1" ? "카카오톡" : "네이버";
    document.getElementById("targetAuthProviderName").innerText = providerName;
    document.getElementById("guideTargetApp").innerText = providerName;

    const waitingEl = document.getElementById("screenAuthWaiting");
    if (waitingEl) waitingEl.classList.remove("is-s05");

    sessionStorage.setItem("haru_auth_expires_at", firstData.expires_at);
    sessionStorage.setItem("haru_auth_provider", STATE.loginTypeLevel || "1");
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
  if (sessionStorage.getItem("haru_checkup_retrieving") === "true") return;

  STATE.isSubmitting = true;
  sessionStorage.setItem("haru_checkup_retrieving", "true");
  sessionStorage.setItem("haru_checkup_reg_id", STATE.registrationId);

  const btnSubmit = document.getElementById("btnSubmitSecondAuth");
  if (btnSubmit) btnSubmit.disabled = true;

  // screenProgress 화면 전환 및 단계 초기화 (1. 본인인증 확인: 완료, 2. 검진 결과 조회: 진행 중, 3. 결과 분석: 대기)
  updateS08Progress("done", "in-progress", "waiting");
  showScreen("screenProgress");

  logDev(`[3단계] '인증했어요' 클릭 → screenProgress 진행 화면 전환 및 서버 2차 확인/조회 시작 (mode=${STATE.mockScenario || 'CANDiY Real API'})`);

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
      sessionStorage.removeItem("haru_checkup_retrieving");

      // 0. 가입 진행 계정 12시간 만료
      if (data.error_code === "REGISTRATION_EXPIRED" || 
          data.error_message?.includes("12시간") ||
          data.error_message?.includes("유효하지 않")) {
        handleRegistrationExpired();
        return;
      }

      // 1. 외부 앱 인증 미완료
      if (data.error_code === "AUTH_NOT_COMPLETED" || data.error_code === "4001") {
        const appName = STATE.loginTypeLevel === "1" ? "카카오톡" : "네이버";
        showScreen("screenAuthWaiting");
        const authWaitingEl = document.getElementById("screenAuthWaiting");
        if (authWaitingEl) authWaitingEl.classList.add("is-s05");
        showToast(`아직 인증이 완료되지 않았어요. ${appName}에서 [인증하기]를 누른 뒤 다시 눌러 주세요.`);
        logDev("⏳ 외부 앱 미완료 상태 응답 → 사용자 안내 및 재확인 대기 (S-01-05)");
        return;
      }

      // 2. 이미 서버에서 처리 중 (중복 방지 락 감지 시 중복 호출 없이 대기/폴링)
      if (data.error_code === "ALREADY_PROCESSING") {
        logDev("⚠️ 이미 서버에서 2차 조회가 진행 중 → 중복 요청 방지 및 폴링 대기로 전환");
        pollCheckupStatus(STATE.registrationId);
        return;
      }

      // 3. 4분 30초 만료
      if (data.error_code === "EXPIRED_AUTH" || data.requires_new_first_request) {
        clearInterval(STATE.timerInterval);
        showPopup("popupExpired");
        logDev("⏱️ 서버 시각 기준 4분 30초 만료 에러");
        return;
      }

      // 4. 조회 실패 (완료로 표시하지 않고 기존 오류 화면 이동)
      if (data.error_code === "NHIS_SERVER_ERROR" || data.error_code === "NETWORK_TIMEOUT" || data.error_code === "FETCH_FAILED") {
        showScreen("screenFetchError");
        logDev(`❌ 검진결과 조회 실패 (${data.error_code}) → 가입 미완료 유지`);
        return;
      }

      // 5. 저장 실패 (검진 결과 조회 완료, 저장 실패 안내 화면)
      if (data.error_code === "SAVE_FAILED" || data.error_code === "STORAGE_WRITE_ERROR") {
        updateS08Progress("done", "done", "waiting");
        showScreen("screenSaveError");
        logDev(`💾 데이터 저장 실패 (${data.error_code}) → 정상 회원 전환 보류`);
        return;
      }

      alert(data.error_message || "검진결과 조회 처리 중 오류가 발생했습니다.");
      showScreen("screenAuthWaiting");
      return;
    }

    // 성공! 실제 처리 상태 연동
    await handleCheckupSuccess(data);
  } catch (err) {
    sessionStorage.removeItem("haru_checkup_retrieving");
    alert("서버 통신 실패: " + err.message);
    showScreen("screenAuthWaiting");
  } finally {
    STATE.isSubmitting = false;
    if (btnSubmit) {
      btnSubmit.disabled = false;
    }
  }
}

// ---------------- 실제 조회 및 분석 상태 연동 처리 ----------------
async function handleCheckupSuccess(data) {
  // 타이머 정지
  if (STATE.timerInterval) clearInterval(STATE.timerInterval);
  sessionStorage.removeItem("haru_checkup_retrieving");

  STATE.userId = data.user_id;
  if (data.user_id) {
    localStorage.setItem("haru_user_id", data.user_id);
  }
  localStorage.removeItem("haru_registration_id");

  const user = data.user;
  const rec = data.checkup_record;

  // 조회가 끝났으므로 '검진 결과 조회'를 완료로 변경
  // 분석이 시작되므로 '결과 분석'을 진행 중으로 변경
  updateS08Progress("done", "done", "in-progress");

  // CANDiY 조회가 성공하고 실제 결과가 0건인 경우에만 0건 결과 화면 표시
  if (data.is_empty_result === true) {
    logDev(`🔍 조회 성공 · 검진결과 0건 (선택한 조회 기간에 결과 없음) → 0건 결과 안내 화면`);
    await delay(700);
    showScreen("screenResultEmpty");
    return;
  }

  // 결과 객체 누락 시 0건으로 왜곡하지 않고 조회 실패 화면 표시
  if (!rec) {
    logDev(`⚠️ 검진결과 데이터 객체 누락 → 결과 없음(0건)이 아닌 조회 실패 화면으로 이동`);
    showScreen("screenFetchError");
    return;
  }

  // 결과 데이터 준비
  const userName = user?.name || "회원";
  const completeNameEl = document.getElementById("completeUserName");
  if (completeNameEl) completeNameEl.innerText = userName;

  let formattedDate = "-";
  if (rec.checkup_date) {
    const rawDigits = String(rec.checkup_date).replace(/[^0-9]/g, "");
    if (rawDigits.length >= 8) {
      formattedDate = `${rawDigits.slice(0, 4)}.${rawDigits.slice(4, 6)}.${rawDigits.slice(6, 8)}`;
    } else if (String(rec.checkup_date).includes("-")) {
      formattedDate = String(rec.checkup_date).replace(/-/g, ".");
    } else {
      formattedDate = String(rec.checkup_date);
    }
  }
  const orgStr = rec.organization_name || "지정 검진센터";
  const completeMetaEl = document.getElementById("completeCheckupMeta");
  if (completeMetaEl) completeMetaEl.innerText = `${formattedDate} · ${orgStr}`;

  // 결과 분석 진행 애니메이션 유지 후 완료 처리
  await delay(800);
  updateS08Progress("done", "done", "done");
  await delay(500);

  logDev(`🎉 조회 및 결과 분석 정상 완료 → 기존 요약 화면(screenComplete)으로 이동`);
  showScreen("screenComplete");
}

// ---------------- 중복 요청 방지 및 폴링 대기 ----------------
async function pollCheckupStatus(regId) {
  let attempts = 0;
  const maxAttempts = 30;

  const pollInterval = setInterval(async () => {
    attempts++;
    try {
      const res = await fetch(`/api/registration/${regId}/status`);
      const statusData = await res.json();

      if (!statusData.success || attempts >= maxAttempts) {
        clearInterval(pollInterval);
        sessionStorage.removeItem("haru_checkup_retrieving");
        showScreen("screenFetchError");
        return;
      }

      if (statusData.status === "COMPLETED") {
        clearInterval(pollInterval);
        sessionStorage.removeItem("haru_checkup_retrieving");
        const meRes = await fetch("/api/auth/me", { credentials: "same-origin" });
        const meData = await meRes.json();
        if (meData.authenticated && meData.user) {
          localStorage.removeItem("haru_registration_id");
          await handleCheckupSuccess({
            user_id: meData.user.user_id,
            user: meData.user,
            checkup_record: meData.health_record?.record,
            is_empty_result: meData.health_record?.is_empty_result
          });
          return;
        }
        showScreen("screenComplete");
        return;
      }

      if (statusData.status === "SAVE_FAILED") {
        clearInterval(pollInterval);
        sessionStorage.removeItem("haru_checkup_retrieving");
        showScreen("screenSaveError");
        return;
      }

      if (statusData.status === "WAITING_EXTERNAL_AUTH") {
        clearInterval(pollInterval);
        sessionStorage.removeItem("haru_checkup_retrieving");
        showScreen("screenAuthWaiting");
        const authWaitingEl = document.getElementById("screenAuthWaiting");
        if (authWaitingEl) authWaitingEl.classList.add("is-s05");
        return;
      }
    } catch (e) {
      // 통신 일시 오류 시 재시도
    }
  }, 1000);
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
    if (data.is_empty_result === true) {
      showScreen("screenResultEmpty");
    } else if (data.checkup_record) {
      showScreen("screenComplete");
    } else {
      showScreen("screenFetchError");
    }
    logDev("✅ 저장 재시도 성공 및 정상 회원 전환 완료");
  } catch (err) {
    alert("저장 오류: " + err.message);
  }
}

// ---------------- 10가지 테스트 케이스 실행 핸들러 ----------------
async function triggerDevTestCase(testCase, subCase = null) {
  logDev(`🧪 테스트 케이스 실행: <strong>${testCase}</strong>${subCase ? ` (서브: ${subCase})` : ""}`);

  // 화면 진행 및 타이머 정리
  if (STATE.timerInterval) clearInterval(STATE.timerInterval);
  hideSheet();
  hidePopup("popupExpired");
  sessionStorage.removeItem("haru_checkup_retrieving");
  sessionStorage.removeItem("haru_checkup_reg_id");

  try {
    // 1. 처음부터 보기 / 신규 가입
    if (testCase === "reset_intro") {
      if (subCase === "splash01") {
        showScreen("screenSplash01");
        showToast("스플래시 1 (S-00-02_splash01) 화면으로 이동했습니다.");
        return;
      }
      if (subCase === "splash02") {
        showScreen("screenSplash02");
        showToast("스플래시 2 (S-00-02_splash02) 화면으로 이동했습니다.");
        return;
      }
      try {
        await fetch("/api/auth/logout", { method: "POST" });
      } catch (e) {}
      localStorage.removeItem("haru_registration_id");
      localStorage.removeItem("haru_user_id");
      STATE.registrationId = null;
      STATE.userId = null;
      STATE.mockScenario = null;
      STATE.socialUid = "dev_user_kakao_" + Date.now().toString().slice(-4);
      showToast("처음 화면(인트로)으로 이동했습니다.");
      showScreen("screenIntro");
      return;
    }

    // 2. 기존 회원 로그인
    if (testCase === "existing_user") {
      const setupRes = await fetch("/api/dev/setup-scenario", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenario: "seed_existing_user" })
      });
      const setupData = await setupRes.json();
      if (!setupData.success) {
        alert("기존 회원 셋업 실패: " + setupData.error_message);
        return;
      }

      STATE.socialProvider = "kakao";
      STATE.socialUid = setupData.social_uid || "dev_user_kakao_001";
      const loginRes = await fetch("/api/auth/social-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: STATE.socialProvider,
          social_uid: STATE.socialUid
        })
      });
      const loginData = await loginRes.json();
      if (loginData.success && loginData.action === "LOGIN_EXISTING") {
        STATE.userId = loginData.user.user_id;
        localStorage.setItem("haru_user_id", STATE.userId);
        localStorage.removeItem("haru_registration_id");
        showToast("기존 회원으로 정상 로그인되었습니다.");
        if (loginData.is_empty_result === true) {
          showScreen("screenResultEmpty");
        } else if (loginData.has_checkup_data && loginData.checkup_record) {
          const host = window.location.hostname || "localhost";
          window.location.href = window.HARU_SUMMARY_URL || `http://${host}:3000/summary`;
        } else {
          relinkCheckupForCurrentUser();
        }
      } else {
        alert("기존 회원 로그인 실패");
      }
      return;
    }

    // 3. 만 19세 미만
    if (testCase === "minor") {
      const setupRes = await fetch("/api/dev/setup-scenario", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenario: "prepare_pending", step: "terms" })
      });
      const setupData = await setupRes.json();
      if (!setupData.success) return alert("시나리오 준비 실패");

      STATE.registrationId = setupData.registration_id;
      localStorage.setItem("haru_registration_id", STATE.registrationId);

      // 생년월일 만 16세로 본인확인 요청 실행
      const verifyRes = await fetch(`/api/registration/${STATE.registrationId}/verify-identity`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          legal_name: "김청소년",
          birthdate: "20100515",
          phone_no: "01012345678",
          telecom: "0",
          scenario: "minor"
        })
      });
      const verifyData = await verifyRes.json();
      if (!verifyData.is_adult || verifyData.error_code === "MINOR_USER") {
        logDev("🛑 만 19세 미만 제한 감지 → S-00-07 화면 전환");
        showScreen("screenMinor");
      } else {
        alert("미성년자 차단 검증 실패");
      }
      return;
    }

    // 4. 가입 진행 중 재방문
    if (testCase === "resume") {
      const setupRes = await fetch("/api/dev/setup-scenario", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenario: "prepare_pending", step: "adult" })
      });
      const setupData = await setupRes.json();
      if (!setupData.success) return alert("시나리오 준비 실패");

      STATE.registrationId = setupData.registration_id;
      localStorage.setItem("haru_registration_id", STATE.registrationId);

      const statusRes = await fetch(`/api/registration/${STATE.registrationId}/status`);
      const statusData = await statusRes.json();
      renderResumeScreen(statusData);
      showToast("이전 가입 진행 계정을 감지했습니다.");
      showScreen("screenResume");
      return;
    }

    // 5. 가입 유효시간 만료
    if (testCase === "expired_12h") {
      const setupRes = await fetch("/api/dev/setup-scenario", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenario: "expire_12h" })
      });
      const setupData = await setupRes.json();
      if (!setupData.success) return alert("시나리오 준비 실패");

      STATE.registrationId = setupData.registration_id;
      localStorage.setItem("haru_registration_id", setupData.registration_id);
      const statusRes = await fetch(`/api/registration/${STATE.registrationId}/status`);
      const statusData = await statusRes.json();

      if (statusData.is_expired || statusData.status === "EXPIRED") {
        handleRegistrationExpired();
      } else {
        alert("만료 상태 검증 실패");
      }
      return;
    }

    // 6. 외부 인증 대기·실패·시간 만료
    if (testCase === "auth_waiting") {
      const setupRes = await fetch("/api/dev/setup-scenario", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenario: "prepare_pending", step: "waiting_auth" })
      });
      const setupData = await setupRes.json();
      if (!setupData.success) return alert("시나리오 준비 실패");

      STATE.registrationId = setupData.registration_id;
      localStorage.setItem("haru_registration_id", STATE.registrationId);
      STATE.loginTypeLevel = "1"; // 카카오톡

      const authWaitingEl = document.getElementById("screenAuthWaiting");

      if (subCase === "waiting" || !subCase) {
        if (authWaitingEl) authWaitingEl.classList.remove("is-s05");
        startAuthTimer(setupData.expires_at || new Date(Date.now() + 270000).toISOString());
        showScreen("screenAuthWaiting");
        showToast("카카오톡 간편인증 대기 상태로 설정되었습니다.");
        return;
      }

      if (subCase === "failed") {
        startAuthTimer(setupData.expires_at || new Date(Date.now() + 270000).toISOString());
        showScreen("screenAuthWaiting");
        if (authWaitingEl) authWaitingEl.classList.add("is-s05");
        showToast("아직 인증이 완료되지 않았어요. 카카오톡에서 [인증하기]를 누른 뒤 다시 눌러 주세요.", 4000);
        return;
      }

      if (subCase === "expired") {
        showScreen("screenAuthWaiting");
        showPopup("popupExpired");
        showToast("인증 유효시간(4분 30초)이 만료되었습니다.", 3000);
        return;
      }
    }

    // 7. 검진 결과 0건
    if (testCase === "empty_checkup") {
      const setupRes = await fetch("/api/dev/setup-scenario", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenario: "prepare_pending", step: "ready_for_second" })
      });
      const setupData = await setupRes.json();
      if (!setupData.success) return alert("시나리오 준비 실패");

      STATE.registrationId = setupData.registration_id;
      STATE.mockScenario = "adult_empty_data";

      // 2차 간편인증 요청 (adult_empty_data)
      const res = await fetch(`/api/registration/${STATE.registrationId}/candiy/second-request`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mock_scenario: "adult_empty_data" })
      });
      const data = await res.json();
      if (data.success && data.is_empty_result) {
        await handleCheckupSuccess(data);
        showToast("검진 결과 0건 안내 화면으로 이동했습니다.");
      } else {
        alert("검진 결과 0건 처리 실패: " + (data.error_message || ""));
      }
      return;
    }

    // 8. 검진 조회 실패
    if (testCase === "fetch_failed") {
      const setupRes = await fetch("/api/dev/setup-scenario", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenario: "prepare_pending", step: "ready_for_second" })
      });
      const setupData = await setupRes.json();
      if (!setupData.success) return alert("시나리오 준비 실패");

      STATE.registrationId = setupData.registration_id;
      STATE.mockScenario = "fetch_failed";

      const res = await fetch(`/api/registration/${STATE.registrationId}/candiy/second-request`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mock_scenario: "fetch_failed" })
      });
      const data = await res.json();
      if (!data.success && (data.error_code === "FETCH_FAILED" || data.error_code === "NHIS_SERVER_ERROR")) {
        showScreen("screenFetchError");
        showToast("건강보험공단 검진 조회 실패 화면으로 이동했습니다.");
      } else {
        alert("조회 실패 시뮬레이션 처리 오류");
      }
      return;
    }

    // 9. 검진 저장 실패
    if (testCase === "save_failed") {
      const setupRes = await fetch("/api/dev/setup-scenario", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenario: "prepare_pending", step: "ready_for_second" })
      });
      const setupData = await setupRes.json();
      if (!setupData.success) return alert("시나리오 준비 실패");

      STATE.registrationId = setupData.registration_id;
      STATE.mockScenario = "save_failed";

      const res = await fetch(`/api/registration/${STATE.registrationId}/candiy/second-request`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mock_scenario: "save_failed" })
      });
      const data = await res.json();
      if (!data.success && (data.error_code === "SAVE_FAILED" || data.error_code === "STORAGE_WRITE_ERROR")) {
        updateS08Progress("done", "done", "waiting");
        showScreen("screenSaveError");
        showToast("검진 데이터 저장 실패 화면으로 이동했습니다.");
      } else {
        alert("저장 실패 시뮬레이션 처리 오류");
      }
      return;
    }

    // 10. 데이터 모두 삭제 후 초기 상태
    if (testCase === "reset_storage") {
      const confirmed = window.confirm(
        "개발용 테스트 계정과 Mock 데이터를 모두 삭제하고 초기 상태로 되돌릴까요?\n\n(※ 실제 회원 및 운영 환경 데이터는 절대 삭제되지 않습니다.)"
      );
      if (!confirmed) return;

      const resetRes = await fetch("/api/dev/reset", { method: "POST" });
      const resetData = await resetRes.json();
      if (resetData.success) {
        localStorage.clear();
        sessionStorage.clear();
        STATE.registrationId = null;
        STATE.userId = null;
        STATE.mockScenario = null;
        showToast("개발용 테스트 데이터가 안전하게 초기화되었습니다.");
        showScreen("screenIntro");
        logDev(`🧹 개발 테스트 계정 ${resetData.deleted_users_count || 0}개 및 Mock 데이터 초기화 완료`);
      } else {
        alert("데이터 초기화 실패: " + (resetData.error_message || ""));
      }
      return;
    }

    // 미정의 케이스
    alert(`케이스 [${testCase}]는 처리 준비 중입니다.`);
  } catch (err) {
    alert("시나리오 실행 중 오류: " + err.message);
  }
}

// ---------------- 개발 시나리오 프리셋 트리거 (호환용) ----------------
function triggerDevScenario(scenario) {
  triggerDevTestCase(scenario);
}

// ---------------- 테스트 패널 열기/닫기 토글 ----------------
document.addEventListener("DOMContentLoaded", () => {
  const btnToggleDev = document.getElementById("btnToggleDevPanel");
  const panel = document.getElementById("testCasesPanel");
  if (btnToggleDev && panel) {
    btnToggleDev.addEventListener("click", () => {
      panel.classList.toggle("collapsed");
    });
  }
});
