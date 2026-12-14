import time
import requests
from datetime import datetime, timezone
from typing import Dict, Any, Optional, Tuple, List
from backend.config import Config

class CandiyError(Exception):
    def __init__(self, code: str, message: str, retryable: bool = False, requires_new_first_request: bool = False):
        self.code = code
        self.message = message
        self.retryable = retryable
        self.requires_new_first_request = requires_new_first_request
        super().__init__(f"[{code}] {message}")

class CandiyAdapter:
    def __init__(self, api_key: Optional[str] = None, base_url: Optional[str] = None):
        self.api_key = (api_key if api_key is not None else Config.CANDIY_API_KEY).strip()
        self.base_url = (base_url or Config.CANDIY_BASE_URL).rstrip("/")
        self.endpoint = f"{self.base_url}/v1/nhis/checkup"

    def request_first_auth(self, req_id: str, login_type: str, legal_name: str,
                           birthdate: str, phone_no: str, telecom: str,
                           force_mock: bool = False) -> Dict[str, Any]:
        """
        CANDiY 건강검진 1차 간편인증 요청:
        - 실제 API 모드: 실제 API 키가 있으면 실제 CANDiY API를 호출하여 카카오톡/네이버 알림톡을 발송합니다.
        - Mock 자동 대체 금지: 실제 인증 모드인데 API 키가 누락되었거나 통신 실패 시 Mock으로 자동 우회하지 않고 명확한 에러를 반환합니다.
        - force_mock: 개발 시나리오 테스트에서 명시적으로 Mock을 요청한 경우에만 Mock 응답을 반환합니다.
        """
        now = datetime.now()
        start_year = Config.CANDIY_START_YEAR or str(now.year - 1)
        end_year = Config.CANDIY_END_YEAR or str(now.year)
        
        # VE-010 방지: 모든 하이픈/공백 제거 후 순수 11자리 숫자 추출
        clean_phone = "".join(c for c in phone_no if c.isdigit())
        if len(clean_phone) != 11 or not clean_phone.startswith(("010", "011", "016", "017", "018", "019")):
            raise CandiyError("VE-010", "전화번호는 11자리 숫자로 입력해 주세요. (예: 01012345678)", retryable=False, requires_new_first_request=True)

        clean_birth = birthdate.replace(".", "").replace("-", "").strip()
        if len(clean_birth) != 8 or not clean_birth.isdigit():
            raise CandiyError("VE-009", "생년월일은 8자리 YYYYMMDD 형식이어야 합니다.", retryable=False, requires_new_first_request=True)

        payload = {
            "id": req_id,
            "loginTypeLevel": str(login_type),  # "1": 카카오톡, "6": 네이버
            "legalName": legal_name,
            "birthdate": clean_birth,
            "phoneNo": clean_phone,             # 11자리 숫자 문자열
            "telecom": str(telecom),            # "0": SKT, "1": KT, "2": LG U+
            "startDate": start_year,
            "endDate": end_year,
            "inquiryType": "0"                  # 일반 건강검진
        }

        # 1. Mock 모드 동작 조건:
        # - force_mock이 지정되었거나 환경변수 Config.ENABLE_DEV_MOCK이 True인 경우 Mock으로 동작
        # - 단, Config.ENABLE_DEV_MOCK이 False(Real API 모드 또는 운영 환경)인 상태에서 force_mock을 시도하면 MOCK_FORBIDDEN 에러
        if force_mock or Config.ENABLE_DEV_MOCK:
            if not Config.ENABLE_DEV_MOCK:
                raise CandiyError("MOCK_FORBIDDEN", "운영 환경에서는 Mock 테스트를 사용할 수 없습니다.")
            return self._mock_first_auth(payload)

        # 2. Real API 모드: (Config.ENABLE_DEV_MOCK이 False인 상태)
        # - 반드시 유효한 api_key가 존재해야 함. 없으면 에러 (Mock으로 자동 우회 절대 금지)
        if not self.api_key:
            raise CandiyError(
                "MISSING_API_KEY",
                "CANDiY API 키가 설정되지 않았습니다. backend/.env 파일의 CANDIY_API_KEY를 확인해 주세요.",
                retryable=False,
                requires_new_first_request=True
            )

        headers = {
            "Content-Type": "application/json",
            "x-api-key": self.api_key
        }

        try:
            resp = requests.post(self.endpoint, json=payload, headers=headers, timeout=Config.CANDIY_TIMEOUT_SECONDS)
            data = resp.json()
        except requests.exceptions.Timeout:
            raise CandiyError("NETWORK_TIMEOUT", "CANDiY 연동 대기시간을 초과했습니다. 잠시 후 다시 시도해 주세요.", retryable=True)
        except Exception as e:
            raise CandiyError("NETWORK_ERROR", f"CANDiY 통신 오류가 발생했습니다. 네트워크 연결을 확인해 주세요.", retryable=True)

        if resp.status_code != 200 or data.get("status") != "success":
            code = str(data.get("code") or f"HTTP_{resp.status_code}")
            raw_msg = str(data.get("message") or "1차 간편인증 요청에 실패했습니다.")
            # 오류 메시지 내 API 키 노출 방지 마스킹
            masked_msg = raw_msg.replace(self.api_key, "***") if self.api_key else raw_msg
            print(f"[-] CANDiY 1차 요청 실패: HTTP {resp.status_code}, code={code}, message={masked_msg}")
            raise CandiyError(code, masked_msg, retryable=False, requires_new_first_request=True)

        auth_data = data.get("data")
        if not auth_data or not auth_data.get("transactionId"):
            raise CandiyError("INVALID_RESPONSE", "1차 간편인증 응답에 필수 트랜잭션 식별자가 누락되었습니다.", retryable=False, requires_new_first_request=True)

        return {
            "transactionId": str(auth_data.get("transactionId")),
            "jobIndex": int(auth_data.get("jobIndex", 1)),
            "threadIndex": int(auth_data.get("threadIndex", 1)),
            "multiFactorTimestamp": int(auth_data.get("multiFactorTimestamp", 0))
        }

    def request_second_auth(self, req_id: str, login_type: str, legal_name: str,
                            birthdate: str, phone_no: str, telecom: str,
                            multi_factor_info: Dict[str, Any],
                            mock_scenario: Optional[str] = None) -> Tuple[bool, Optional[Dict[str, Any]], Optional[str]]:
        """
        CANDiY 건강검진 2차 확인 및 검진결과 조회:
        - 실제 API 모드: 실제 API 키가 있으면 실제 CANDiY 2차 API를 호출합니다.
        - Mock 자동 대체 금지: 실제 인증 모드에서는 Mock으로 자동 우회하지 않습니다.
        """
        now = datetime.now()
        start_year = Config.CANDIY_START_YEAR or str(now.year - 1)
        end_year = Config.CANDIY_END_YEAR or str(now.year)
        clean_phone = "".join(c for c in phone_no if c.isdigit())
        clean_birth = birthdate.replace(".", "").replace("-", "").strip()

        # multiFactorInfo 정수형 및 필수값 타입 보장
        sanitized_mfa = {
            "transactionId": str(multi_factor_info.get("transactionId") or ""),
            "jobIndex": int(multi_factor_info.get("jobIndex", 1)),
            "threadIndex": int(multi_factor_info.get("threadIndex", 1)),
            "multiFactorTimestamp": int(multi_factor_info.get("multiFactorTimestamp", 0))
        }

        payload = {
            "id": req_id,
            "loginTypeLevel": str(login_type),
            "legalName": legal_name,
            "birthdate": clean_birth,
            "phoneNo": clean_phone,
            "telecom": str(telecom),
            "startDate": start_year,
            "endDate": end_year,
            "inquiryType": "0",
            "isContinue": "1",
            "multiFactorInfo": sanitized_mfa
        }

        # 1. Mock 모드 동작 조건:
        # - mock_scenario가 명시되었거나 환경변수 Config.ENABLE_DEV_MOCK이 True인 경우 Mock으로 동작
        # - 단, Config.ENABLE_DEV_MOCK이 False(Real API 모드 또는 운영 환경)인 상태에서 mock_scenario를 시도하면 MOCK_FORBIDDEN 에러
        if mock_scenario or Config.ENABLE_DEV_MOCK:
            if not Config.ENABLE_DEV_MOCK:
                raise CandiyError("MOCK_FORBIDDEN", "운영 환경에서는 Mock 시나리오를 실행할 수 없습니다.")
            return self._mock_second_auth(payload, mock_scenario)

        # 2. Real API 모드: (Config.ENABLE_DEV_MOCK이 False인 상태)
        # - 반드시 유효한 api_key가 존재해야 함. 없으면 에러 (Mock으로 자동 우회 절대 금지)
        if not self.api_key:
            raise CandiyError(
                "MISSING_API_KEY",
                "CANDiY API 키가 누락되어 2차 검진결과를 조회할 수 없습니다.",
                retryable=False
            )

        headers = {
            "Content-Type": "application/json",
            "x-api-key": self.api_key
        }

        try:
            resp = requests.post(self.endpoint, json=payload, headers=headers, timeout=Config.CANDIY_TIMEOUT_SECONDS)
            res_json = resp.json()
        except requests.exceptions.Timeout:
            raise CandiyError("NETWORK_TIMEOUT", "CANDiY 통신 제한시간을 초과했습니다.", retryable=True)
        except Exception as e:
            raise CandiyError("NETWORK_ERROR", "네트워크 통신 오류가 발생했습니다.", retryable=True)

        if resp.status_code != 200 or res_json.get("status") != "success":
            code = str(res_json.get("code") or f"HTTP_{resp.status_code}")
            msg = str(res_json.get("message") or "검진결과 조회에 실패했습니다.")

            # 외부 인증 미완료 코드 구분 (카카오/네이버 앱에서 아직 [인증하기]를 안 누른 경우)
            if "완료되지 않았습니다" in msg or "인증을 완료" in msg or code in ["4001", "AUTH_NOT_COMPLETED", "2001", "MFA_PENDING"]:
                raise CandiyError("AUTH_NOT_COMPLETED", "외부 앱에서 아직 인증이 완료되지 않았습니다.", retryable=True, requires_new_first_request=False)
            
            # 인증 만료 또는 방식 불일치
            if "만료" in msg or "시간" in msg or code in ["4002", "EXPIRED_AUTH", "METHOD_MISMATCH"]:
                raise CandiyError("EXPIRED_AUTH", "인증 시간이 지났어요. 보안을 위해 4분 30초 안에 인증해야 해요.", retryable=False, requires_new_first_request=True)

            raise CandiyError(code, msg, retryable=False)

        raw_data = res_json.get("data")
        if not raw_data:
            raise CandiyError("INVALID_RESPONSE", "성공 응답에 필수 검진 데이터 구조가 누락되었습니다.")

        parsed_data = self.parse_and_standardize_checkup(raw_data)
        return True, parsed_data, None

    @classmethod
    def parse_and_standardize_checkup(cls, data: Dict[str, Any]) -> Dict[str, Any]:
        overview_list: List[Dict[str, Any]] = data.get("overviewList") or []
        result_list: List[Dict[str, Any]] = data.get("resultList") or []
        reference_list: List[Dict[str, Any]] = data.get("referenceList") or []

        # 검진결과 0건 판정: overviewList와 resultList가 모두 비어있거나 overviewList의 첫 항목이 빈 객체인 경우
        if not overview_list and not result_list:
            return {
                "is_empty": True,
                "record": None,
                "references": reference_list
            }

        def parse_date(d_str: Any) -> Optional[str]:
            if not d_str or not isinstance(d_str, str):
                return None
            clean = d_str.strip().replace(".", "-").replace("/", "-")
            if len(clean) == 8 and clean.isdigit():
                return f"{clean[:4]}-{clean[4:6]}-{clean[6:8]}"
            return clean

        # 최신 검진일 기준 정렬
        sorted_overviews = sorted(overview_list, key=lambda x: parse_date(x.get("checkupDate")), reverse=True)
        latest_overview = sorted_overviews[0] if sorted_overviews else {}

        matched_result = None
        if result_list:
            sorted_results = sorted(result_list, key=lambda x: parse_date(x.get("checkupDate")), reverse=True)
            matched_result = sorted_results[0]

        bp_raw = latest_overview.get("bloodPressure")
        systolic, diastolic = None, None
        if bp_raw and isinstance(bp_raw, str) and "/" in bp_raw:
            parts = bp_raw.split("/")
            if len(parts) == 2 and parts[0].strip().isdigit() and parts[1].strip().isdigit():
                systolic = int(parts[0].strip())
                diastolic = int(parts[1].strip())

        waist_val = latest_overview.get("waist")
        if waist_val is None or waist_val == "":
            waist_val = latest_overview.get("waists")

        # 감마지티피(CANDiY 공식 필드명: yGPT 또는 gammaGTP)
        gamma_gtp_val = latest_overview.get("yGPT")
        if gamma_gtp_val is None or gamma_gtp_val == "":
            gamma_gtp_val = latest_overview.get("gammaGTP")

        # 신사구체여과율(GFR 또는 eGFR)
        gfr_val = latest_overview.get("GFR")
        if gfr_val is None or gfr_val == "":
            gfr_val = latest_overview.get("eGFR")

        def safe_float(val: Any) -> Optional[float]:
            if val is None or val == "":
                return None
            try:
                return float(str(val).replace(",", "").strip())
            except (ValueError, TypeError):
                return None

        record = {
            "checkup_date": parse_date(latest_overview.get("checkupDate") or (matched_result.get("checkupDate") if matched_result else None)),
            "organization_name": (matched_result.get("organizationName") if matched_result else None) or latest_overview.get("organizationName") or "지정 검진센터",
            "checkup_type": (matched_result.get("checkupType") if matched_result else None) or "일반검진",
            "blood_pressure_raw": bp_raw,
            "systolic": systolic,
            "diastolic": diastolic,
            "fasting_blood_glucose": safe_float(latest_overview.get("fastingBloodGlucose")),
            "total_cholesterol": safe_float(latest_overview.get("totalCholesterol")),
            "hdl_cholesterol": safe_float(latest_overview.get("HDLCholesterol") or latest_overview.get("hdlCholesterol")),
            "ldl_cholesterol": safe_float(latest_overview.get("LDLCholesterol") or latest_overview.get("ldlCholesterol")),
            "triglyceride": safe_float(latest_overview.get("triglyceride")),
            "bmi": safe_float(latest_overview.get("BMI") or latest_overview.get("bmi")),
            "waist": safe_float(waist_val),
            "hemoglobin": safe_float(latest_overview.get("hemoglobin")),
            "serum_creatinine": safe_float(latest_overview.get("serumCreatinine")),
            "gfr": safe_float(gfr_val),
            "ast": safe_float(latest_overview.get("AST") or latest_overview.get("ast")),
            "alt": safe_float(latest_overview.get("ALT") or latest_overview.get("alt")),
            "gamma_gtp": safe_float(gamma_gtp_val),
            "evaluations": {
                "overall": latest_overview.get("evaluation") or (matched_result.get("evaluation") if matched_result else None),
                "bp_eval": latest_overview.get("bpEvaluation"),
                "glucose_eval": latest_overview.get("glucoseEvaluation"),
                "lipid_eval": latest_overview.get("lipidEvaluation")
            },
            "is_empty_result": False
        }

        return {
            "is_empty": False,
            "record": record,
            "references": reference_list
        }

    # ---------------- Mock Fallback Simulations ----------------
    def _mock_first_auth(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        """개발/테스트 전용 Mock 1차 간편인증 응답 생성"""
        return {
            "transactionId": f"mock_tx_{int(time.time())}_{payload['id'][:8]}",
            "jobIndex": 1,
            "threadIndex": 1,
            "multiFactorTimestamp": int(time.time() * 1000)
        }

    def _mock_second_auth(self, payload: Dict[str, Any], scenario: Optional[str]) -> Tuple[bool, Optional[Dict[str, Any]], Optional[str]]:
        """개발/테스트 전용 Mock 2차 검진결과 응답 생성"""
        if scenario == "auth_not_completed":
            raise CandiyError("AUTH_NOT_COMPLETED", "외부 앱에서 아직 인증이 완료되지 않았습니다.", retryable=True, requires_new_first_request=False)
        elif scenario in ("expired_auth", "auth_expired"):
            raise CandiyError("EXPIRED_AUTH", "인증 시간이 지났어요. 보안을 위해 4분 30초 안에 인증해야 해요.", retryable=False, requires_new_first_request=True)
        elif scenario == "fetch_failed":
            raise CandiyError("NHIS_SERVER_ERROR", "국민건강보험공단 시스템 점검 중입니다.", retryable=True, requires_new_first_request=False)
        elif scenario in ("empty_checkup", "adult_empty_data"):
            return True, {"is_empty": True, "record": None, "references": []}, None

        # 정상 데이터 시뮬레이션 기본 반환 (S-02-03 실제 표준 데이터)
        mock_raw_data = {
            "overviewList": [{
                "checkupDate": "2026.10.16",
                "organizationName": "OO의원",
                "bloodPressure": "134/86",
                "fastingBloodGlucose": "112",
                "totalCholesterol": "180",
                "HDLCholesterol": "55",
                "LDLCholesterol": "110",
                "triglyceride": "130",
                "BMI": "23.1",
                "waist": "84.5",
                "hemoglobin": "13.1",
                "serumCreatinine": "0.8",
                "GFR": "98",
                "AST": "28",
                "ALT": "38",
                "yGPT": "41",
                "evaluation": "정상B(경계)",
                "bpEvaluation": "주의",
                "glucoseEvaluation": "경계",
                "lipidEvaluation": "정상"
            }],
            "resultList": [{
                "checkupDate": "2026.10.16",
                "organizationName": "OO의원",
                "checkupType": "일반검진"
            }],
            "referenceList": []
        }
        return True, self.parse_and_standardize_checkup(mock_raw_data), None
