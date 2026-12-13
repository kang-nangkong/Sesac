import os
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent

# 로컬 개발 환경용 .env 로드:
# - 로컬 개발 환경: .env 설정이 항상 우선 적용되도록 override=True (셸/터미널 환경변수 오염 및 캐싱 방지)
# - 운영 배포 환경: 시스템/클라우드 환경변수 우선 적용 원칙 유지 (override=False)
project_env_path = BASE_DIR / ".env"
_is_prod = (os.environ.get("FLASK_ENV") or os.environ.get("HARU_ENV") or "").lower() == "production"
if project_env_path.exists():
    load_dotenv(dotenv_path=project_env_path, override=(not _is_prod))

class Config:
    # 1. 실행 환경 구분 (FLASK_ENV 또는 HARU_ENV, 기본값: development)
    ENV = os.environ.get("FLASK_ENV") or os.environ.get("HARU_ENV") or "development"
    IS_PRODUCTION = (ENV.lower() == "production")
    
    # 2. Flask 디버그 모드: 운영 환경(production)에서는 절대적으로 비활성화(False)
    if IS_PRODUCTION:
        DEBUG = False
    else:
        DEBUG = os.environ.get("FLASK_DEBUG", "True").lower() in ("true", "1", "yes")

    # 3. 세션 보안키
    SECRET_KEY = os.environ.get("SECRET_KEY", "haru-secure-session-key-2026")
    if IS_PRODUCTION and SECRET_KEY == "haru-secure-session-key-2026":
        # 운영 환경 배포 시 기본 더미 키 사용 방지 권고 (또는 배포 환경 경고)
        pass
    
    # 4. CANDiY Health Checkup API 설정
    CANDIY_BASE_URL = os.environ.get("CANDIY_BASE_URL", "https://api.candiy.io").rstrip("/")
    CANDIY_API_KEY = os.environ.get("CANDIY_API_KEY", "").strip()
    CANDIY_START_YEAR = os.environ.get("CANDIY_START_YEAR", "").strip()
    CANDIY_END_YEAR = os.environ.get("CANDIY_END_YEAR", "").strip()
    CANDIY_TIMEOUT_SECONDS = int(os.environ.get("CANDIY_TIMEOUT_SECONDS", "30"))
    
    # 5. 유효시간 및 재시도 제한 규격
    PENDING_REGISTRATION_LIFETIME_SECONDS = 12 * 3600  # 12시간 (재접속/재시도로 연장 금지)
    AUTH_REQUEST_LIFETIME_SECONDS = 270  # 간편인증 4분 30초 (서버 시각 기준)
    MAX_RETRY_COUNT = 3  # 단계별 최대 시도 횟수 (최초 1회 포함)
    
    # 6. 스토리지 경로 (서버 환경에 맞게 상대경로 유지)
    DATA_DIR = BASE_DIR / "data"
    USERS_FILE = DATA_DIR / "users.json"
    PENDING_REGISTRATIONS_FILE = DATA_DIR / "pending_registrations.json"
    HEALTH_RECORDS_FILE = DATA_DIR / "health_records.json"
    LOGS_DIR = DATA_DIR / "logs"

    # 7. Mock vs Real API 모드 명확한 분리
    # - 운영 환경(production)에서는 보안 및 정합성을 위해 ENABLE_DEV_MOCK 절대 불허 (항상 False)
    # - 개발 환경에서는 환경변수 ENABLE_DEV_MOCK 설정값을 따름 (기본값: False)
    if IS_PRODUCTION:
        ENABLE_DEV_MOCK = False
    else:
        ENABLE_DEV_MOCK = os.environ.get("ENABLE_DEV_MOCK", "False").lower() in ("true", "1", "yes")

    HAS_REAL_CANDIY_KEY = bool(CANDIY_API_KEY)
