import uuid
from datetime import datetime, timezone
from enum import Enum
from typing import Optional, Dict, Any, List

class RegistrationStatus(str, Enum):
    AGREED_TERMS = "AGREED_TERMS"
    SOCIAL_AUTHENTICATED = "SOCIAL_AUTHENTICATED"
    PENDING_REGISTERED = "PENDING_REGISTERED"
    IDENTITY_VERIFIED = "IDENTITY_VERIFIED"
    ADULT_CONFIRMED = "ADULT_CONFIRMED"
    CANDIY_FIRST_REQUESTED = "CANDIY_FIRST_REQUESTED"
    WAITING_EXTERNAL_AUTH = "WAITING_EXTERNAL_AUTH"
    CANDIY_SECOND_REQUESTED = "CANDIY_SECOND_REQUESTED"
    FETCH_SUCCESS_HAS_DATA = "FETCH_SUCCESS_HAS_DATA"
    FETCH_SUCCESS_EMPTY = "FETCH_SUCCESS_EMPTY"
    FETCH_FAILED = "FETCH_FAILED"
    SAVE_FAILED = "SAVE_FAILED"
    COMPLETED = "COMPLETED"
    REJECTED_MINOR = "REJECTED_MINOR"
    EXPIRED = "EXPIRED"
    CANCELLED = "CANCELLED"

class AgreementType(str, Enum):
    SERVICE_TERMS = "SERVICE_TERMS"          # 서비스 이용약관 (필수)
    CHECKUP_COLLECTION = "CHECKUP_COLLECTION"  # 건강검진 정보 수집·이용 (필수)
    PRIVACY_POLICY = "PRIVACY_POLICY"          # 개인정보 처리 안내 (고지)
    AI_PERSONALIZATION = "AI_PERSONALIZATION"  # AI 맞춤 답변 (선택 - 가입 후 챗봇 진입 시)
    AI_CHATBOT_PRIVACY = "AI_CHATBOT_PRIVACY"  # AI 챗봇 이용 개인정보 동의

def generate_uuid() -> str:
    return str(uuid.uuid4())

def current_iso() -> str:
    return datetime.now(timezone.utc).isoformat()
