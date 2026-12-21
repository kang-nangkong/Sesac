import os
import time
import requests
import math
from datetime import datetime, timezone, timedelta, date
from typing import Dict, Any, Optional, Tuple, List
from backend.config import Config

KST = timezone(timedelta(hours=9))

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

    @classmethod
    def calculate_checkup_year_range(cls, ref_timestamp: Optional[int] = None) -> Tuple[str, str]:
        """
        건강검진 조회 연도 계산:
        - 정책: 한국 서비스 운영 기준(KST) 현재 연도를 포함한 최근 10개 연도 동적 계산
          (조회 시작 연도 = 기준 연도 - 9, 조회 종료 연도 = 기준 연도)
        - 자동 갱신: 매년 코드를 수정하지 않아도 KST 기준 연도에 따라 자동으로 갱신됨
        - 1차/2차 인증 일치 보장: ref_timestamp(1차 인증 밀리초 타임스탬프)가 전달되면
          인증 진행 도중 연도가 변경되는 경우에도 동일 인증 건의 조회 기간이 일치함
        - 환경변수 우선순위:
          1) 기본 정책: KST 기준 최근 10개 연도 동적 계산 (CANDIY_OVERRIDE_YEARS=True가 아닌 한 항상 적용되어
             기존 backend/.env 및 .env.example에 남아있는 2024~2026 레거시 설정값과 충돌하지 않고 정상 동작)
          2) 오버라이드: Config.CANDIY_OVERRIDE_YEARS 또는 os.environ의 CANDIY_OVERRIDE_YEARS가 활성화되어 있고
             CANDIY_START_YEAR, CANDIY_END_YEAR가 명시된 경우에만 해당 연도 고정값 적용
        """
        override_flag = getattr(Config, "CANDIY_OVERRIDE_YEARS", False) or \
                        os.environ.get("CANDIY_OVERRIDE_YEARS", "False").lower() in ("true", "1", "yes")
        if override_flag and Config.CANDIY_START_YEAR and Config.CANDIY_END_YEAR:
            return str(Config.CANDIY_START_YEAR), str(Config.CANDIY_END_YEAR)

        if ref_timestamp and isinstance(ref_timestamp, (int, float)) and ref_timestamp > 0:
            try:
                ref_dt = datetime.fromtimestamp(ref_timestamp / 1000.0, tz=KST)
            except Exception:
                ref_dt = datetime.now(KST)
        else:
            ref_dt = datetime.now(KST)

        end_year = ref_dt.year
        start_year = end_year - 9
        return str(start_year), str(end_year)

    def request_first_auth(self, req_id: str, login_type: str, legal_name: str,
                           birthdate: str, phone_no: str, telecom: str,
                           force_mock: bool = False) -> Dict[str, Any]:
        """
        CANDiY 건강검진 1차 간편인증 요청:
        - 실제 API 모드: 실제 API 키가 있으면 실제 CANDiY API를 호출하여 카카오톡/네이버 알림톡을 발송합니다.
        - Mock 자동 대체 금지: 실제 인증 모드인데 API 키가 누락되었거나 통신 실패 시 Mock으로 자동 우회하지 않고 명확한 에러를 반환합니다.
        - force_mock: 개발 시나리오 테스트에서 명시적으로 Mock을 요청한 경우에만 Mock 응답을 반환합니다.
        """
        start_year, end_year = self.calculate_checkup_year_range()
        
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
            "multiFactorTimestamp": int(auth_data.get("multiFactorTimestamp", 0)),
            "startYear": str(start_year),
            "endYear": str(end_year)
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
        start_year = multi_factor_info.get("startYear") if multi_factor_info else None
        end_year = multi_factor_info.get("endYear") if multi_factor_info else None
        if not start_year or not end_year:
            mfa_ts = multi_factor_info.get("multiFactorTimestamp") if multi_factor_info else None
            start_year, end_year = self.calculate_checkup_year_range(mfa_ts)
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

        def parse_date(d_str: Any) -> Optional[str]:
            if not d_str or not isinstance(d_str, str):
                return None
            clean = d_str.strip().replace(".", "-").replace("/", "-")
            if len(clean) == 8 and clean.isdigit():
                clean = f"{clean[:4]}-{clean[4:6]}-{clean[6:8]}"
            parts = clean.split("-")
            if len(parts) == 3 and len(parts[0]) == 4 and len(parts[1]) in (1, 2) and len(parts[2]) in (1, 2):
                try:
                    y = int(parts[0])
                    m = int(parts[1])
                    d = int(parts[2])
                    if 1900 <= y <= 2100:
                        valid_date = date(y, m, d)
                        return valid_date.isoformat()
                except (ValueError, TypeError):
                    return None
            return None

        def is_general_checkup(item: Dict[str, Any]) -> bool:
            ctype = str(item.get("checkupType") or item.get("checkup_type") or "").strip()
            non_general_keywords = ("암", "구강", "치과", "위암", "대장암", "간암", "유방암", "자궁경부암", "폐암")
            if ctype and any(kw in ctype for kw in non_general_keywords) and "일반" not in ctype:
                return False
            return True

        def is_valid_bp(bp: Any) -> bool:
            if not bp or not isinstance(bp, str) or "/" not in bp:
                return False
            parts = bp.split("/")
            if len(parts) == 2 and parts[0].strip().isdigit() and parts[1].strip().isdigit():
                return True
            return False

        def is_valid_numeric(val: Any) -> bool:
            if val is None or val == "":
                return False
            try:
                f = float(str(val).replace(",", "").strip())
                return math.isfinite(f)
            except (ValueError, TypeError):
                return False

        def safe_float(val: Any) -> Optional[float]:
            if val is None or val == "":
                return None
            try:
                f = float(str(val).replace(",", "").strip())
                return f if math.isfinite(f) else None
            except (ValueError, TypeError):
                return None

        def is_valid_proteinuria(val: Any) -> bool:
            if val is None:
                return False
            s = str(val).strip()
            if not s or s.lower() in ("none", "null", "미시행", "미측정", "undefined"):
                return False
            s_lower = s.lower()
            # 1. 경계 (약양성)
            is_trace = (
                s in ('±', '+-', '약양성', '약양성(±)', 'trace', 'Trace') or
                '약양성' in s or
                '±' in s or
                '+-' in s or
                s_lower == 'trace'
            )
            # 2. 정상 (음성, '-' 포함)
            is_negative = (
                not is_trace and
                (s in ('음성', '-', '0', 'negative', 'Negative') or s_lower == 'negative')
            )
            # 3. 양성 (양성, '+', '1+', '2+', '3+', 'positive' 등)
            is_positive = (
                not is_trace and
                not is_negative and
                ('양성' in s or '+' in s or 'positive' in s_lower)
            )
            return is_negative or is_trace or is_positive

        def get_valid_numeric_value(item: Dict[str, Any], *keys: str) -> Any:
            for k in keys:
                if k in item:
                    val = item[k]
                    if is_valid_numeric(val):
                        return val
            return None

        def get_valid_proteinuria_value(item: Dict[str, Any], *keys: str) -> Any:
            for k in keys:
                if k in item:
                    val = item[k]
                    if is_valid_proteinuria(val):
                        return val
            return None

        def has_valid_measurements(ov: Dict[str, Any]) -> bool:
            if not isinstance(ov, dict):
                return False
            # 1) 혈압 (공식 API bloodPressure 필드 기준 일치)
            if is_valid_bp(ov.get("bloodPressure")):
                return True
            # 2) 수치형 주요 및 세부 검진 항목
            numeric_alias_groups = (
                ("fastingBloodGlucose",),
                ("totalCholesterol",),
                ("HDLCholesterol", "hdlCholesterol"),
                ("LDLCholesterol", "ldlCholesterol"),
                ("triglyceride",),
                ("BMI", "bmi"),
                ("waist", "waists"),
                ("hemoglobin",),
                ("serumCreatinine",),
                ("GFR", "eGFR"),
                ("AST", "ast"),
                ("ALT", "alt"),
                ("yGPT", "gammaGTP"),
            )
            for keys in numeric_alias_groups:
                val = get_valid_numeric_value(ov, *keys)
                if val is not None:
                    return True
            # 3) 요검사: 요단백 (CANDiY/NHIS 지원 별칭)
            proteinuria_raw = get_valid_proteinuria_value(ov, "proteinuria", "urinaryProtein", "urineProtein")
            if proteinuria_raw is not None:
                return True
            return False

        # 유효한 일반건강검진 overview 필터링 (유효 일자 및 실제 측정값 1개 이상 필수)
        valid_overviews: List[Tuple[str, Dict[str, Any]]] = []
        for ov in overview_list:
            if not isinstance(ov, dict):
                continue
            if not is_general_checkup(ov):
                continue
            d = parse_date(ov.get("checkupDate"))
            if d and has_valid_measurements(ov):
                valid_overviews.append((d, ov))

        # overview가 없거나 모든 기록에 측정값이 없는 경우: 검진 결과 0건(is_empty=True) 처리
        if not valid_overviews:
            return {
                "is_empty": True,
                "record": None,
                "references": reference_list
            }

        # 최신 일반건강검진 선택 (checkupDate 실제 검진일 기준 내림차순 정렬)
        valid_overviews.sort(key=lambda x: x[0], reverse=True)
        target_date, latest_overview = valid_overviews[0]

        def normalize_org(org: Any) -> str:
            if not org or not isinstance(org, str):
                return ""
            return " ".join(org.strip().split())

        def get_valid_id(item: Dict[str, Any], id_key: str) -> Optional[str]:
            if id_key not in item:
                return None
            raw = item[id_key]
            if raw is None:
                return None
            val = str(raw).strip()
            if not val or val.lower() in ("none", "null"):
                return None
            return val

        ov_org = normalize_org(latest_overview.get("organizationName"))

        # resultList 중 target_date와 정확히 일치하고 동일 검진 건으로 검증된 항목만 매칭
        matched_result: Optional[Dict[str, Any]] = None
        candidates: List[Dict[str, Any]] = []
        for res in result_list:
            if not isinstance(res, dict):
                continue
            if not is_general_checkup(res):
                continue
            res_d = parse_date(res.get("checkupDate"))
            # 1) 검진일 불일치 시 고유 ID나 기관명이 같더라도 절대 동일 검진 건으로 결합 금지
            if res_d != target_date:
                continue

            # 2) 유효 식별자 충돌 검사: 양쪽 모두 유효한 식별자가 존재하나 값이 다르면 결합 금지
            id_mismatch = False
            for id_key in ("checkupId", "manageNo", "resId", "id", "seq"):
                ov_id = get_valid_id(latest_overview, id_key)
                res_id = get_valid_id(res, id_key)
                if ov_id is not None and res_id is not None and ov_id != res_id:
                    id_mismatch = True
                    break
            if id_mismatch:
                continue

            # 3) 기관명 충돌 검사: 양쪽에 모두 기관명이 존재할 경우 공백 정규화 후 정확히 일치해야 함 (부분 문자열 매칭 금지)
            res_org = normalize_org(res.get("organizationName"))
            if ov_org and res_org and ov_org != res_org:
                continue

            candidates.append(res)

        # 후보 중 동일 검진 건 단일 특정
        if candidates:
            if ov_org:
                exact_org_matches = [c for c in candidates if normalize_org(c.get("organizationName")) == ov_org]
                if len(exact_org_matches) == 1:
                    matched_result = exact_org_matches[0]
                elif len(exact_org_matches) > 1:
                    # 동일 날짜, 동일 기관명의 결과가 여러 개 존재하는 경우
                    # 양쪽 모두 유효한 식별자가 존재하고 정확히 일치하는 후보만 필터링
                    id_matches = []
                    for c in exact_org_matches:
                        for id_key in ("checkupId", "manageNo", "resId", "id", "seq"):
                            ov_id = get_valid_id(latest_overview, id_key)
                            c_id = get_valid_id(c, id_key)
                            if ov_id is not None and c_id is not None and ov_id == c_id:
                                id_matches.append(c)
                                break
                    # 유효한 식별자로 단 1건만 특정된 경우에만 매칭 (null, 빈 식별자 오매칭 방지)
                    if len(id_matches) == 1:
                        matched_result = id_matches[0]
            else:
                if len(candidates) == 1:
                    matched_result = candidates[0]

        bp_raw = latest_overview.get("bloodPressure")
        systolic, diastolic = None, None
        if is_valid_bp(bp_raw):
            parts = str(bp_raw).split("/")
            systolic = int(parts[0].strip())
            diastolic = int(parts[1].strip())

        raw_proteinuria = get_valid_proteinuria_value(latest_overview, "proteinuria", "urinaryProtein", "urineProtein")
        if raw_proteinuria is None and matched_result:
            raw_proteinuria = get_valid_proteinuria_value(matched_result, "proteinuria", "urinaryProtein", "urineProtein")
        proteinuria_val = str(raw_proteinuria).strip() if raw_proteinuria is not None else None

        record = {
            "checkup_date": parse_date(latest_overview.get("checkupDate") or (matched_result.get("checkupDate") if matched_result else None)),
            "organization_name": (matched_result.get("organizationName") if matched_result else None) or latest_overview.get("organizationName") or "지정 검진센터",
            "checkup_type": (matched_result.get("checkupType") if matched_result else None) or "일반검진",
            "blood_pressure_raw": bp_raw,
            "systolic": systolic,
            "diastolic": diastolic,
            "fasting_blood_glucose": safe_float(get_valid_numeric_value(latest_overview, "fastingBloodGlucose")),
            "total_cholesterol": safe_float(get_valid_numeric_value(latest_overview, "totalCholesterol")),
            "hdl_cholesterol": safe_float(get_valid_numeric_value(latest_overview, "HDLCholesterol", "hdlCholesterol")),
            "ldl_cholesterol": safe_float(get_valid_numeric_value(latest_overview, "LDLCholesterol", "ldlCholesterol")),
            "triglyceride": safe_float(get_valid_numeric_value(latest_overview, "triglyceride")),
            "bmi": safe_float(get_valid_numeric_value(latest_overview, "BMI", "bmi")),
            "waist": safe_float(get_valid_numeric_value(latest_overview, "waist", "waists")),
            "hemoglobin": safe_float(get_valid_numeric_value(latest_overview, "hemoglobin")),
            "serum_creatinine": safe_float(get_valid_numeric_value(latest_overview, "serumCreatinine")),
            "gfr": safe_float(get_valid_numeric_value(latest_overview, "GFR", "eGFR")),
            "ast": safe_float(get_valid_numeric_value(latest_overview, "AST", "ast")),
            "alt": safe_float(get_valid_numeric_value(latest_overview, "ALT", "alt")),
            "gamma_gtp": safe_float(get_valid_numeric_value(latest_overview, "yGPT", "gammaGTP")),
            "proteinuria": proteinuria_val,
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
            "multiFactorTimestamp": int(time.time() * 1000),
            "startYear": str(payload.get("startDate")),
            "endYear": str(payload.get("endDate"))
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
