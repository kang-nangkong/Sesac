# 하루 통합 코드 적용 및 실행

기준: GitHub Desktop의 `integration/haru` 브랜치에 `main`, `soomin`, `SEOYEON` 브랜치를 차례로 합친 상태.

## 적용

`HARU_integration_update.patch`를 저장소 루트에서 `git apply --check`로 확인한 다음 `git apply`로 적용한다. 변경된 파일을 GitHub Desktop의 Changes에서 검토하고 커밋한다. `.env`, API 키, 실제 검진결과, `backend/data/*.json`은 커밋하지 않는다.

## 로컬 실행

터미널 세 개에서 각각 실행한다. 처음 한 번은 의존성을 설치한다.

```sh
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
HARU_ENV=development ENABLE_DEV_MOCK=true .venv/bin/python app.py
```

```sh
cd chatbot
node server.js
```

```sh
cd frontend
npm ci
BACKEND_INTERNAL_URL=http://127.0.0.1:5001 npm run dev -- --hostname 127.0.0.1 --port 3000
```

모든 화면에서 같은 호스트명(`127.0.0.1` 또는 `localhost`)을 사용한다. 로그인 `:5001`, 건강요약 `:3000/summary`, 챗봇 `:3000/chat/`. 필요하면 `frontend/.env.example`을 참고해 프록시 목적지를 설정한다. 개발용 건강검진 데이터만 사용한다.

## 연결 방식

- Flask 세션으로 로그인 회원을 식별한다. 요약카드는 `/api/auth/me`로 본인의 검진정보를 받는다.
- 요약카드의 챗봇 버튼은 Next.js의 `/chat/` 화면을 연다.
- 챗봇 질문은 Next.js `/api/chat`을 거쳐 Node 챗봇으로 간다. 이 단계에서 서버가 로그인과 AI 개인화 동의를 확인하고, 동의한 회원의 검진값만 전달한다. 브라우저가 보낸 `userId`와 검진값은 사용하지 않는다.
- 챗봇은 `AI_PERSONALIZATION` 선택 동의 여부와 검진 결과 유무에 따라 일반 답변 또는 개인화 답변을 제공한다.

## 배포 전 확인할 사항

- 현재 소셜 로그인 API는 브라우저의 `social_uid` 값을 받고 실제 카카오·네이버 토큰을 서버에서 검증하지 않는다. 실회원·실검진 데이터를 연결하기 전에 인증 제공사 검증을 구현해야 한다.
- AI 챗봇 Node 서버는 환경변수가 없으면 배포된 Cloud Run으로 질문을 전달한다. 실제 검진값 전송 전 에이전트 주소와 데이터 처리·동의 범위를 확인한다.
- `HARU_SUMMARY_URL`, `CHATBOT_INTERNAL_URL`, `BACKEND_INTERNAL_URL`, 쿠키 보안 설정과 프록시 주소는 배포 환경에 맞게 설정한다.
- 가입 화면에서 추가한 `AI_CHATBOT_PRIVACY` 필수 동의 문구와 별도의 AI 개인화 선택 동의 문구가 정책과 일치하는지 검토한다.
