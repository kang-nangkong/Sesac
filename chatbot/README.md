# HARU · AI 루루 챗봇 화면 (모바일 웹 v1)

SVG 시안(S-04-02 ~ S-04-08)을 보고 HTML/CSS/JS로 새로 만든 챗봇 화면. 빌드 도구 없이 `index.html`을 열면 동작한다.

## 디자인 메인 규칙 (모든 화면 공통)
- 폰트 Pretendard, Line height 150%, Letter spacing -1.8% → `tokens.css`의 `--lh`, `--ls`를 body에 한 번 적용
- 도형 Round 15 → `--r: 15px`. 원형(아바타, 아이콘 버튼)과 얇은 막대(게이지, 스켈레톤), 말풍선 꼬리 모서리는 예외

## 파일 구조
```
index.html        화면 마크업 (안내 / 대화 / 동의 바텀시트)
css/tokens.css    색·반경·폰트 토큰 (시안에서 추출, iOS Color 에셋으로 옮기기 쉽게)
css/app.css       레이아웃·컴포넌트 스타일
js/mock-users.js  테스트용 목업 유저 U001~U005 (검진 데이터)
js/config.js      설정: 에이전트 모드/엔드포인트, 사용자 검진정보 여부, 추천 질문
js/agent.js       HaruAgent.ask() — 화면과 에이전트 사이 유일한 연결점 (지금은 목업)
js/views.js       말풍선, 게이지 카드, 로딩, 오류 등 화면 조각
js/app.js         화면 흐름과 상태
assets/ruru.svg   루루 캐릭터 (시안 SVG에서 추출)
```

## 테스트 유저 (목업 데이터)
- `js/mock-users.js`에 U001~U005. U002는 haru-mock-mcp 데이터 그대로, 나머지는 판정 유형별 예시(정상A / 경계 / 질환의심 / 빈혈 의심 / 검진정보 없음).
- 앱 화면에는 유저 ID·성별·나이를 노출하지 않음. 유저 선택은 화면 밖 데스크톱 데모 패널(폭 900px 이상)에서만 하고, 고른 유저는 기기에 기억됨.
- 동의 여부는 유저마다 따로 저장. 바꾸면 대화가 새로 시작되고, 그 유저가 아직 동의 전이면 동의 시트가 다시 뜸. 검진정보 없는 유저(U005)는 동의 시트 없이 일반 답변.
- 동의한 유저는 추천 질문이 그 유저의 경계·의심 항목으로 바뀌고, 서버(/api/chat)에는 선택된 유저의 검진 데이터가 `context.checkupData`로 넘어감.
- 실제 앱에서는 `applyUser()` 대신 로그인 회원의 검진 조회 결과로 `HARU_CONFIG.user`를 채우면 됨.

## 화면 흐름
1. 처음 진입 → **안내 화면** (S-04-05-1) → "AI 루루 시작하기"
2. 검진정보가 있으면 → **동의 바텀시트** (S-04-02)
3. **빈 대화 = 홈** (S-04-05): 캐릭터, 추천 질문, 입력창
4. 질문 전송 → **답변 작성 중** (S-04-06) → **답변** (S-04-07, 수치 게이지·출처·후속 질문 칩) 또는 **오류** (S-04-08, 다시 시도)

## GCP / Gemini 에이전트 연결 모드
`js/config.js`의 `agentMode`로 3가지 모드를 지원합니다:

1. **`gemini` (현재 활성화 ✨)**:
   - 브라우저에서 Google Gemini API(`gemini-flash-lite-latest`)를 직접 호출하여 실제 AI 루루와 대화합니다.
   - Vertex AI Agent Studio에서 정의한 루루의 전 페르소나 및 안전 규칙(AR-01~AR-41)을 프롬프트에 탑재했습니다.
   - 질문에 맞춰 실시간으로 **지표 게이지 바, 소제목, 출처, 후속 질문 칩**을 완벽하게 동적 생성합니다.
   - `[선택] 검진 결과 활용 동의` 시, 최근 검진 결과(U002 검진 데이터: 공복혈당 118, 혈압 134/86 등)를 바탕으로 개인화 분석을 수행합니다.
2. **`mock`**:
   - 오프라인 또는 API 키 없이 테스트할 때 사용하는 로컬 목업 모드.
3. **`remote`**:
   - 추후 백엔드 팀에서 FastAPI / Cloud Run 중계 서버를 별도로 구축했을 때 `agentEndpoint`로 연결하는 모드.

## iOS 이전 메모
- 응답 JSON(AgentReply)을 그대로 Swift `Codable`로 옮기면 화면 렌더 로직을 같은 구조로 재사용 가능.
- 뒤로가기는 `window.HaruBridge.close()`가 있으면 호출 (웹뷰에서 앱이 주입).
- safe-area 패딩, 한글 IME Enter 처리, 키보드 올라올 때 하단 고정 반영됨.

## 시안에 없어서 추측한 부분
- 빈 대화(S-04-05)를 별도 홈이 아닌 "대화가 없을 때의 채팅 화면"으로 봄. 첫 질문을 보내면 같은 화면이 대화로 바뀜.
- S-04-05의 TBD 자리: 동의 여부에 따라 "검진결과를 바탕으로 답변해요" / "일반 건강정보로 답변해요" 칩으로 채움.
- 동의 시트: [선택] 항목인데 시안 버튼이 비활성 상태라, 체크해야 버튼이 켜지게 함. (확인 필요)
- 동의 시트 바깥(어두운 영역)을 누르면 챗봇을 나감. 오른쪽 화살표는 동의 상세 문구를 펼침(문구는 임시).
- 메뉴(≡) 항목: 새 대화 시작 / 검진결과 활용 동의 설정 / AI 루루 안내 보기.
- 안내 화면은 한 번 보면 다시 안 뜸(기기 localStorage). 대화 내용은 아직 저장 안 함(새로고침 시 초기화).
- 하단 안내 문구는 시안마다 "~요/~다" 섞여 있어 "~요"로 통일.
- 목업 답변 문구·수치 기준(공복혈당 100/126)은 예시. 실제 문구는 에이전트가 생성.

## 배포 (Cloud Run)
- `server.js`가 정적 파일과 `POST /api/chat`을 함께 서빙. Gemini API 키는 서버 환경변수 `GEMINI_API_KEY`에만 둠 (브라우저 코드에 키 없음).
- 화면은 `agentMode: 'remote'`, `agentEndpoint: '/api/chat'`으로 같은 서버를 호출. `index.html`을 파일로 직접 열면 목업으로 동작.
- 로컬 실행: `GEMINI_API_KEY=키 node server.js` → http://localhost:8080
- `.gcloudignore`로 `.env.txt`, `_legacy/`는 업로드하지 않음.

## 지식 사전 (knowledge/)
- `haru_knowledge_v01.txt`(건강 지식·판단 기준·출처)는 통째로, `haru_data_dictionary_v0.2.txt`(데이터 사전)는 질문과 관련된 행만 서버가 Gemini 지시문에 넣음.
- 출처는 AI가 고른 지식 행 ID·근거 ID를 서버가 사전의 '출처' 시트와 대조해 "기관 「자료명」" 형태로 만듦(공식 출처 없이 사전 행만 참고하면 "HARU 건강 정보 기준"). 검수용 행 번호는 응답 JSON의 `refs`(화면에 안 그림)와 Cloud Run 로그에만 남김. 사전에 없는 ID는 버리고, 참고한 게 없으면 출처를 표시하지 않음.
- 사전을 고치면 같은 이름으로 `knowledge/`에 덮어쓰고 재배포.

## GCP 에이전트 'Haru' 연결 (2026-12-13)
- `/api/chat`은 자체 프롬프트 없이 Agent Designer의 'Haru' 배포본(Agent Platform Runtime)에 `:streamQuery`로 질문을 보냄. 답변 규칙·지식은 에이전트 지침과 지식 파일에만 있음.
- 서버가 보내는 메시지 구성: `[검진 기록]`(checkupData JSON + checkupDateLabel), `[이전 대화]`, `[사용자 질문]`, `[응답 형식]`(화면 JSON 형식 안내). 검진 데이터가 없으면 `[검진 기록]`을 빼고 보냄.
- 환경변수 `HARU_AGENT_ENGINE=projects/…/locations/…/reasoningEngines/…`. 인증은 Cloud Run 서비스 계정(ADC). 429는 최대 3번 재시도, 실패하면 502.
- 옛 자체 프롬프트 원문: `prompts/legacy-system-prompt.txt` (원래 server.js 99~161줄). `knowledge/` 파일은 이제 서버가 쓰지 않음(에이전트 지식 파일이 기준).

## 로컬 실행 (2026-12-14)
- `node server.js` → http://localhost:8080 (Node 20 이상, 설치할 패키지 없음).
- 로컬에서 `HARU_AGENT_ENGINE`을 넣지 않으면 `/api/chat` 질문을 배포된 Cloud Run 서버로 그대로 넘겨 답을 받아 옴(`HARU_CHAT_UPSTREAM`으로 주소 변경 가능). Cloud Run에서는 이 우회 없이 에이전트를 직접 호출.
- 게이지 라벨: 구간이 좁아 경계값 숫자와 구간 이름이 한 줄에 안 들어가면 숫자(위)·이름(아래) 두 줄로 나눠 겹치지 않게 배치.
- CANDiY 검진 조회 연동은 `frontend/[API].zip`에 있어 이 폴더에는 넣지 않음.
