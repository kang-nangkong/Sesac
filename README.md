# Sesac Project

새싹(Sesac) 팀 공동 프로젝트입니다.

## 프로젝트 소개
- 프로젝트명: 하루
- 팀 구성: 3명
- 목적: 서비스 기획 및 MVP 개발

## 폴더 구조
- docs/: 서비스 기획서, WBS, 정책서
- frontend/: HTML, CSS, JavaScript
- backend/: Python, Flask, API
- data/: 테스트 및 샘플 데이터

## 협업 규칙
- main에는 검토된 결과물만 반영합니다.
- 새로운 작업은 반드시 별도 브랜치를 만듭니다.
- 작업 완료 후 GitHub에 푸시하고 PR을 생성합니다.
- 다른 팀원 1명이 확인한 뒤 main에 병합합니다.
- 작업 시작 전에는 최신 main을 내려받습니다.
- API 키, .env, 개인정보, 실제 건강정보 등은 업로드하지 않습니다.

<!-- HARU_LOCAL_GUIDE_START -->

## HARU 로컬 실행 가이드

### 1. 개발 환경

- Python 3.11
- Node.js 24 권장
- npm
- Git 또는 GitHub Desktop
- macOS 기준

### 2. 프로젝트 다운로드

```bash
git clone -b integration/haru https://github.com/kang-nangkong/Sesac.git
cd Sesac
```

### 3. 프로젝트 구성

| 폴더 | 기능 | 포트 |
|---|---|---|
| backend | 회원가입, 본인인증, 검진 연동 | 5001 |
| frontend | 요약카드 | 3000 |
| chatbot | AI 챗봇 | 8080 |

### 4. 최초 라이브러리 설치

```bash
cd backend
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
cd ../frontend
npm ci
cd ..
```

### 5. 환경변수 설정

```bash
test -f backend/.env || cp backend/.env.example backend/.env
test -f chatbot/.env || cp chatbot/.env.example chatbot/.env
chmod 600 backend/.env chatbot/.env
```

- backend/.env: CANDiY_API_KEY 및 안전한 임의의 SECRET_KEY 설정
- chatbot/.env: 필요한 경우 GEMINI_API_KEY 설정
- 기본 챗봇 답변은 기존 Cloud Run 서버를 사용

실제 API Key는 담당자에게 별도로 전달받아 설정합니다.

### 6. 통합 서버 실행

실제 본인인증 모드:

```bash
python3 run_local.py --real
```

모의 인증 모드:

```bash
python3 run_local.py
```

모의 인증은 실제 개인정보가 없는 테스트 환경에서만 사용합니다.

### 7. 서비스 접속

- 서비스 시작: http://127.0.0.1:5001
- 요약카드: http://127.0.0.1:3000/summary
- 챗봇 서버: http://127.0.0.1:8080

팀원들은 각자의 PC에서 서버를 실행한 후
동일한 로컬 주소로 접속할 수 있습니다.

### 8. 서버 종료

서버 실행 터미널에서 Control + C를 누릅니다.

### 9. 오류 해결

- 포트 충돌: 기존 서버 종료
- 본인인증 실패: API Key 및 실행 모드 확인
- 요약카드 연결 실패: 3000 포트 확인
- 챗봇 연결 실패: 8080 포트 및 Cloud Run 연결 확인

### 10. 협업 및 보안

- ZIP 파일 대신 실제 소스코드를 관리합니다.
- 작업 전 최신 코드를 Pull합니다.
- API Key, .env, 실제 회원정보 및 검진정보는 커밋하지 않습니다.
- 수정 후 통합 QA를 진행합니다.
- 외부 공통 링크 제공을 위해서는 별도 배포가 필요합니다.

<!-- HARU_LOCAL_GUIDE_END -->
