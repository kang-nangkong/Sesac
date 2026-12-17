/* HARU 챗봇 설정. 배포 환경별로 이 파일만 바꾸면 된다. */
window.HARU_CONFIG = {
  // 'gemini': 브라우저에서 Gemini AI API 직접 호출 (실시간 실제 AI 연결)
  // 'mock'  : js/agent.js 안의 로컬 목업 응답 사용
  // 'remote': GCP 백엔드 서버(FastAPI / Cloud Run)로 HTTP 요청
  // 배포/로컬 서버(node server.js)에서는 'remote' → 같은 서버의 /api/chat 이 Gemini 를 대신 호출.
  // API 키는 서버 환경변수(GEMINI_API_KEY)에만 둔다. 브라우저 코드에 키를 넣지 말 것.
  // index.html 을 파일로 직접 열 때(file://)는 서버가 없으니 자동으로 'mock' 으로 동작.
  agentMode: location.protocol === 'file:' ? 'mock' : 'remote',

  // 'gemini' 모드(브라우저 직통)를 로컬에서 잠깐 시험할 때만 채움. 배포 전 반드시 비울 것.
  geminiApiKey: '',
  geminiModel: 'gemini-flash-lite-latest',

  // 에이전트 엔드포인트 (server.js 의 /api/chat)
  // 통합 화면(/chat/)에서는 챗봇 서버의 회원용 경로로 보낸다. 챗봇 서버가 로그인 세션으로 검진 기록 전체(eGFR 등)를 직접 받아 넣는다.
  agentEndpoint: location.pathname === '/chat' || location.pathname.startsWith('/chat/') ? '/chat/api/chat/member' : '/api/chat',
  integratedMode: location.pathname === '/chat' || location.pathname.startsWith('/chat/'),
  agentTimeoutMs: 100000,

  // 테스트 기본 유저 (js/mock-users.js 의 userId). 화면에서 바꾸면 기기에 기억된다.
  defaultMockUserId: 'U002',

  // 앱(또는 iOS 웹뷰)이 넣어줄 사용자 상태. 지금은 선택한 목업 유저로 app.js 가 채운다.
  // { userId, hasCheckup, latestCheckupDate, checkupData: { userId, sex, age, date, overallJudgement, items } }
  user: null,

  // 검진 결과를 쓰지 않을 때(미동의·검진정보 없음) 보여줄 추천 질문
  suggestions: [
    '공복혈당 105, 당뇨인가요?',
    '혈압을 낮추려면 뭘 해야 하나요?'
  ],

  storageKey: 'haru.chatbot.v1'
};
