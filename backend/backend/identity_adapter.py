from abc import ABC, abstractmethod
from datetime import datetime, date
from typing import Dict, Any, Optional

class IdentityVerificationResult:
    def __init__(self, success: bool, error_message: Optional[str] = None,
                 legal_name: Optional[str] = None, birthdate: Optional[str] = None,
                 phone_no: Optional[str] = None, telecom: Optional[str] = None,
                 is_adult: Optional[bool] = None, is_mock: bool = True):
        self.success = success
        self.error_message = error_message
        self.legal_name = legal_name
        self.birthdate = birthdate  # YYYYMMDD
        self.phone_no = phone_no
        self.telecom = telecom
        self.is_adult = is_adult
        self.is_mock = is_mock

    def to_dict(self) -> Dict[str, Any]:
        return {
            "success": self.success,
            "error_message": self.error_message,
            "legal_name": self.legal_name,
            "birthdate": self.birthdate,
            "phone_no": self.phone_no,
            "telecom": self.telecom,
            "is_adult": self.is_adult,
            "is_mock": self.is_mock
        }

class BaseIdentityAdapter(ABC):
    @abstractmethod
    def verify(self, payload: Dict[str, Any]) -> IdentityVerificationResult:
        """본인확인 수행 및 검증된 정보 반환"""
        pass

def calculate_korean_age(birthdate_str: str) -> int:
    """
    YYYYMMDD 문자열을 받아 현재 시점 기준 만 나이를 계산합니다.
    사용자 입력값이나 CANDiY에 의존하지 않고 서버 검증 기준을 적용합니다.
    """
    clean_birth = birthdate_str.replace(".", "").replace("-", "").strip()
    if len(clean_birth) != 8 or not clean_birth.isdigit():
        raise ValueError("Invalid birthdate format. Must be YYYYMMDD.")
    
    birth_year = int(clean_birth[:4])
    birth_month = int(clean_birth[4:6])
    birth_day = int(clean_birth[6:8])
    
    today = date.today()
    age = today.year - birth_year
    if (today.month, today.day) < (birth_month, birth_day):
        age -= 1
    return age

class MockIdentityAdapter(BaseIdentityAdapter):
    """
    개발 및 테스트용 모의 본인확인 어댑터.
    실제 본인확인 제휴사(KCB, NICE 등) 계약 및 명세 확정 전까지 교체 가능한 구조로 동작합니다.
    """
    def __init__(self, scenario: str = "adult_normal"):
        self.scenario = scenario

    def verify(self, payload: Dict[str, Any]) -> IdentityVerificationResult:
        # payload에서 지정된 시나리오가 있으면 우선 적용
        scenario = payload.get("scenario", self.scenario)
        
        if scenario == "identity_fail":
            return IdentityVerificationResult(
                success=False,
                error_message="본인확인 정보가 일치하지 않습니다. 통신사 및 명의를 확인해 주세요.",
                is_mock=True
            )
        
        if scenario == "minor":
            # 2010년생 (만 16세 미성년자)
            birth = "20100515"
            age = calculate_korean_age(birth)
            return IdentityVerificationResult(
                success=True,
                legal_name=payload.get("legal_name", "청소년"),
                birthdate=birth,
                phone_no=payload.get("phone_no", "010-9876-5432"),
                telecom=payload.get("telecom", "0"),
                is_adult=(age >= 19),
                is_mock=True
            )
        
        # 기본: 성인 정상 (1998년생)
        birth = payload.get("birthdate", "19980101").replace(".", "").replace("-", "")
        if not birth or len(birth) != 8:
            birth = "19980101"
            
        age = calculate_korean_age(birth)
        return IdentityVerificationResult(
            success=True,
            legal_name=payload.get("legal_name", "홍길동"),
            birthdate=birth,
            phone_no=payload.get("phone_no", "010-1234-5678"),
            telecom=payload.get("telecom", "0"),
            is_adult=(age >= 19),
            is_mock=True
        )

# 실제 연동용 어댑터 스켈레톤 (외부 계약 및 명세 확정 시 구현)
class ProductionIdentityAdapter(BaseIdentityAdapter):
    def __init__(self, api_key: str, merchant_id: str):
        self.api_key = api_key
        self.merchant_id = merchant_id

    def verify(self, payload: Dict[str, Any]) -> IdentityVerificationResult:
        raise NotImplementedError("실제 본인확인 서비스 계약 및 API 명세가 아직 확정되지 않았습니다.")
