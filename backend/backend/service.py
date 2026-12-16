import time
from datetime import datetime, timezone, timedelta
from typing import Dict, Any, Optional, Tuple, List
from backend.config import Config
from backend.models import RegistrationStatus, AgreementType, generate_uuid, current_iso
from backend.storage import Storage
from backend.identity_adapter import MockIdentityAdapter, calculate_korean_age, IdentityVerificationResult
from backend.candiy_adapter import CandiyAdapter, CandiyError

class HaruService:
    def __init__(self, candiy_adapter: Optional[CandiyAdapter] = None):
        self.candiy = candiy_adapter or CandiyAdapter()
        self.identity = MockIdentityAdapter()

    # ---------------- 1. Social Login & Account Check ----------------
    def handle_social_login(self, provider: str, social_uid: str, agreements: Optional[List[Dict[str, Any]]] = None) -> Dict[str, Any]:
        """
        소셜 로그인 콜백/완료 처리:
        1. 기존 활성 회원이면 즉시 로그인 완료 처리 (재인증 불필요)
        2. 동일 소셜 계정의 12시간 이내 가입 진행 계정이 있으면 안전하게 이어하기(RESUME)
        3. 신규 계정이면 가입 진행 계정(PendingRegistration) 생성 (12시간 유효)
        ※ 동일인이 서로 다른 소셜 계정(카카오 vs 네이버)으로 가입하는 것은 허용 (DI 수집/차단 없음)
        """
        if provider not in ["kakao", "naver"]:
            raise ValueError("지원하지 않는 소셜 로그인 제공사입니다.")
        if not social_uid:
            raise ValueError("소셜 사용자 고유 식별자가 누락되었습니다.")

        # 1. 기존 정상 회원 확인
        existing_user = Storage.get_user_by_social(provider, social_uid)
        if existing_user:
            health_rec = Storage.get_health_record_by_user(existing_user["user_id"])
            # health_rec가 없거나 is_empty_result가 명시적으로 True가 아니면 절대 True로 판정 금지 (미연동/실패는 0건이 아님)
            is_empty = bool(health_rec.get("is_empty_result", False)) if health_rec else False
            has_checkup = bool(existing_user.get("has_checkup_data", False))
            return {
                "action": "LOGIN_EXISTING",
                "user": existing_user,
                "has_checkup_data": has_checkup,
                "is_empty_result": is_empty,
                "checkup_record": health_rec.get("record") if health_rec else None
            }

        # 2. 유효한 가입 진행 계정 확인 (12시간 만료 검사)
        pending = Storage.get_pending_by_social(provider, social_uid)
        if pending:
            return {
                "action": "RESUME_PENDING",
                "registration_id": pending["registration_id"],
                "status": pending["current_status"],
                "expires_at": pending["expires_at"],
                "pending_data": pending
            }

        # 3. 신규 가입 진행 계정 생성
        # 이전 만료/취소된 임시 가입 데이터 정리
        Storage.delete_pending_by_social(provider, social_uid)
        now = datetime.now(timezone.utc)
        expires_at = now + timedelta(seconds=Config.PENDING_REGISTRATION_LIFETIME_SECONDS)
        reg_id = generate_uuid()

        # 기본 필수 동의 기록 (클라이언트에서 전달된 경우 검증, 없으면 기본 동의 처리 준비)
        agreements_record = []
        if agreements:
            for ag in agreements:
                agreements_record.append({
                    "type": ag.get("type"),
                    "version": ag.get("version", "2026.12.01"),
                    "agreed_at": ag.get("agreed_at", current_iso()),
                    "is_valid": True
                })
        else:
            agreements_record = [
                {"type": AgreementType.SERVICE_TERMS, "version": "2026.12.01", "agreed_at": current_iso(), "is_valid": True},
                {"type": AgreementType.CHECKUP_COLLECTION, "version": "2026.12.01", "agreed_at": current_iso(), "is_valid": True},
                {"type": AgreementType.PRIVACY_POLICY, "version": "2026.12.01", "agreed_at": current_iso(), "is_valid": True}
            ]

        new_pending = {
            "registration_id": reg_id,
            "social_provider": provider,
            "social_uid": social_uid,
            "current_status": RegistrationStatus.PENDING_REGISTERED.value,
            "created_at": now.isoformat(),
            "expires_at": expires_at.isoformat(),  # 12시간 고정 (재접속/재시도로 연장 금지)
            "agreements": agreements_record,
            "verified_identity": None,
            "is_adult": None,
            "candiy_session": None,
            "temp_checkup_data": None
        }

        Storage.save_pending(new_pending)
        return {
            "action": "NEW_PENDING_CREATED",
            "registration_id": reg_id,
            "status": new_pending["current_status"],
            "expires_at": new_pending["expires_at"],
            "pending_data": new_pending
        }

    # ---------------- 2. Separate Identity Verification & Adult Check ----------------
    def verify_identity_and_check_adult(self, registration_id: str, payload: Dict[str, Any]) -> Dict[str, Any]:
        """
        별도 본인확인 및 만 19세 이상 성인 판정:
        - 교체 가능한 서버 어댑터 사용 (Mock / Production)
        - 검증된 생년월일 기준 만 나이 계산
        - 사용자 입력값이나 CANDiY 인증으로 성인 판단 절대 금지
        - 미성년자는 REJECTED_MINOR 상태로 가입 중단 (CANDiY 미호출)
        """
        pending = Storage.get_pending_by_id(registration_id)
        if not pending:
            raise ValueError("유효하지 않거나 만료된 가입 진행 세션입니다.")
        if pending.get("current_status") == RegistrationStatus.EXPIRED.value:
            raise ValueError("가입 유효시간(12시간)이 만료되었습니다. 처음부터 다시 진행해 주세요.")

        # 본인확인 수행
        verification_res: IdentityVerificationResult = self.identity.verify(payload)

        if not verification_res.success:
            return {
                "success": False,
                "error_message": verification_res.error_message or "본인확인에 실패했습니다.",
                "status": pending["current_status"]
            }

        # 성인 여부 서버 계산
        clean_birth = verification_res.birthdate
        age = calculate_korean_age(clean_birth)
        is_adult = (age >= 19)

        if not is_adult:
            pending["current_status"] = RegistrationStatus.REJECTED_MINOR.value
            pending["is_adult"] = False
            Storage.save_pending(pending)
            return {
                "success": False,
                "is_adult": False,
                "age": age,
                "error_code": "MINOR_USER",
                "error_message": "만 19세 이상부터 이용할 수 있어요. 하루는 성인 국가건강검진 결과를 다뤄요.",
                "status": RegistrationStatus.REJECTED_MINOR.value
            }

        # 성인 확인 완료 -> 검증된 정보 저장
        pending["verified_identity"] = {
            "legal_name": verification_res.legal_name,
            "birthdate": clean_birth,
            "phone_no": verification_res.phone_no,
            "telecom": verification_res.telecom or payload.get("telecom", "0"),
            "verified_at": current_iso(),
            "is_mock": verification_res.is_mock
        }
        pending["is_adult"] = True
        pending["current_status"] = RegistrationStatus.ADULT_CONFIRMED.value
        Storage.save_pending(pending)

        return {
            "success": True,
            "is_adult": True,
            "age": age,
            "verified_identity": pending["verified_identity"],
            "status": RegistrationStatus.ADULT_CONFIRMED.value
        }

    # ---------------- 3. CANDiY 1st Auth Request ----------------
    def request_candiy_first_auth(self, registration_id: str, login_type: str,
                                  telecom: str, phone_no: Optional[str] = None) -> Dict[str, Any]:
        """
        CANDiY 건강검진 1차 간편인증 요청:
        - 성인 확인이 완료된 계정만 요청 가능 (미성년자 차단)
        - 요청 식별값 id 생성 및 4분 30초 타이머 설정
        - 이전 세션이 있었다면 새 요청으로 교체
        """
        pending = Storage.get_pending_by_id(registration_id)
        if not pending:
            raise ValueError("가입 진행 세션을 찾을 수 없습니다.")
        if pending.get("current_status") == RegistrationStatus.EXPIRED.value:
            raise ValueError("가입 유효시간(12시간)이 만료되었습니다. 처음부터 다시 진행해 주세요.")
        if not pending.get("is_adult"):
            raise ValueError("성인 확인이 완료되지 않은 계정은 검진 조회를 요청할 수 없습니다.")

        verified = pending.get("verified_identity") or {}
        legal_name = verified.get("legal_name")
        birthdate = verified.get("birthdate")
        phone = phone_no or verified.get("phone_no")

        if not legal_name or not birthdate or not phone:
            raise ValueError("본인확인 검증 정보(이름, 생년월일, 연락처)가 누락되었습니다.")

        req_id = generate_uuid()
        now = datetime.now(timezone.utc)
        expires_at = now + timedelta(seconds=Config.AUTH_REQUEST_LIFETIME_SECONDS)

        # 1차 요청 호출
        auth_data = self.candiy.request_first_auth(
            req_id=req_id,
            login_type=login_type,
            legal_name=legal_name,
            birthdate=birthdate,
            phone_no=phone,
            telecom=telecom
        )

        candiy_session = {
            "id": req_id,
            "loginTypeLevel": str(login_type),
            "telecom": str(telecom),
            "phone_no": phone,
            "requested_at": now.isoformat(),
            "expires_at": expires_at.isoformat(),
            "multiFactorInfo": auth_data,
            "retry_count": 0,
            "is_processing_second": False
        }

        pending["candiy_session"] = candiy_session
        pending["current_status"] = RegistrationStatus.WAITING_EXTERNAL_AUTH.value
        Storage.save_pending(pending)

        return {
            "success": True,
            "req_id": req_id,
            "loginTypeLevel": str(login_type),
            "expires_at": expires_at.isoformat(),
            "remaining_seconds": Config.AUTH_REQUEST_LIFETIME_SECONDS,
            "status": RegistrationStatus.WAITING_EXTERNAL_AUTH.value
        }

    # ---------------- 4. CANDiY 2nd Auth & Fetch Checkup ----------------
    def process_candiy_second_auth(self, registration_id: str, mock_scenario: Optional[str] = None) -> Dict[str, Any]:
        """
        '인증했어요' 클릭 시 서버 2차 요청 실행:
        - 4분 30초 서버 기준 만료 검사
        - 중복 처리 방지 (is_processing_second 락)
        - 최대 3회 재시도 관리
        - 2차 정상 응답 및 결과 파싱
        - 0건(FETCH_SUCCESS_EMPTY) vs 결과있음(FETCH_SUCCESS_HAS_DATA) 구분
        - 저장 시도 및 성공 시에만 정상 회원(COMPLETED) 전환
        """
        pending = Storage.get_pending_by_id(registration_id)
        if not pending:
            raise ValueError("가입 진행 세션을 찾을 수 없습니다.")
        if pending.get("current_status") == RegistrationStatus.EXPIRED.value:
            raise ValueError("가입 유효시간(12시간)이 만료되었습니다. 처음부터 다시 진행해 주세요.")

        candiy_session = pending.get("candiy_session")
        if not candiy_session:
            raise ValueError("활성화된 1차 간편인증 요청 세션이 없습니다. 1차 인증부터 다시 요청해 주세요.")

        # 1. 서버 시각 기준 4분 30초 만료 검사
        now = datetime.now(timezone.utc)
        req_expires_at = datetime.fromisoformat(candiy_session["expires_at"])
        if now > req_expires_at:
            candiy_session["last_error_code"] = "EXPIRED_AUTH"
            Storage.save_pending(pending)
            return {
                "success": False,
                "error_code": "EXPIRED_AUTH",
                "error_message": "인증 시간이 지났어요. 보안을 위해 4분 30초 안에 인증해야 해요. 새로 인증을 요청해 주세요.",
                "requires_new_first_request": True,
                "status": pending["current_status"]
            }

        # 2. 중복 호출 방지
        if candiy_session.get("is_processing_second"):
            return {
                "success": False,
                "error_code": "ALREADY_PROCESSING",
                "error_message": "현재 인증 결과를 확인하고 있습니다. 잠시만 기다려 주세요.",
                "retryable": True,
                "status": RegistrationStatus.CANDIY_SECOND_REQUESTED.value
            }

        # 3. 재시도 횟수 제한 검사 (최대 3회)
        retry_count = candiy_session.get("retry_count", 0) + 1
        if retry_count > Config.MAX_RETRY_COUNT:
            return {
                "success": False,
                "error_code": "MAX_RETRY_EXCEEDED",
                "error_message": "인증 확인 시도 횟수(3회)를 초과했습니다. 새 인증을 요청해 주세요.",
                "requires_new_first_request": True,
                "status": pending["current_status"]
            }

        # 2차 요청 처리 락 설정
        candiy_session["is_processing_second"] = True
        candiy_session["retry_count"] = retry_count
        pending["current_status"] = RegistrationStatus.CANDIY_SECOND_REQUESTED.value
        Storage.save_pending(pending)

        verified = pending.get("verified_identity", {})

        try:
            is_success, parsed_data, _ = self.candiy.request_second_auth(
                req_id=candiy_session["id"],
                login_type=candiy_session["loginTypeLevel"],
                legal_name=verified.get("legal_name"),
                birthdate=verified.get("birthdate"),
                phone_no=candiy_session.get("phone_no", verified.get("phone_no")),
                telecom=candiy_session.get("telecom", "0"),
                multi_factor_info=candiy_session["multiFactorInfo"],
                mock_scenario=mock_scenario
            )
        except CandiyError as ce:
            candiy_session["is_processing_second"] = False
            candiy_session["last_error_code"] = ce.code
            Storage.save_pending(pending)
            return {
                "success": False,
                "error_code": ce.code,
                "error_message": ce.message,
                "retryable": ce.retryable,
                "requires_new_first_request": ce.requires_new_first_request,
                "retry_count": retry_count,
                "status": pending["current_status"]
            }
        except Exception as e:
            candiy_session["is_processing_second"] = False
            Storage.save_pending(pending)
            return {
                "success": False,
                "error_code": "UNKNOWN_ERROR",
                "error_message": f"검진결과 처리 중 오류가 발생했습니다: {str(e)}",
                "retryable": True,
                "requires_new_first_request": False,
                "status": pending["current_status"]
            }
        finally:
            candiy_session["is_processing_second"] = False
            Storage.save_pending(pending)

        # 4. 조회 결과 분석 및 저장 시도
        is_empty = parsed_data.get("is_empty", False)
        record = parsed_data.get("record")

        # 저장 실패 시뮬레이션 대응 (mock_scenario == "save_failed")
        if mock_scenario == "save_failed":
            pending["current_status"] = RegistrationStatus.SAVE_FAILED.value
            pending["temp_checkup_data"] = parsed_data
            Storage.save_pending(pending)
            return {
                "success": False,
                "error_code": "SAVE_FAILED",
                "error_message": "검진 데이터 저장 중 오류가 발생했습니다. 다시 시도해 주세요.",
                "retryable": True,
                "requires_new_first_request": False,
                "status": RegistrationStatus.SAVE_FAILED.value
            }

        # 5. 정상 저장 및 회원 전환 수행
        try:
            return self._finalize_registration(pending, is_empty, record, parsed_data.get("references"))
        except Exception as se:
            pending["current_status"] = RegistrationStatus.SAVE_FAILED.value
            pending["temp_checkup_data"] = parsed_data
            Storage.save_pending(pending)
            return {
                "success": False,
                "error_code": "STORAGE_WRITE_ERROR",
                "error_message": f"회원 및 검진결과 저장 실패: {str(se)}",
                "retryable": True,
                "status": RegistrationStatus.SAVE_FAILED.value
            }

    # ---------------- 5. Finalize Registration (Atomically) ----------------
    def _finalize_registration(self, pending: Dict[str, Any], is_empty: bool,
                               record: Optional[Dict[str, Any]], references: Any) -> Dict[str, Any]:
        """
        검진 결과 저장 및 가입 완료(정상 회원 전환/업데이트):
        - 신규 회원은 검진 조회 성공 & 결과 저장까지 성공해야 정상 회원이 됨
        - 0건도 '결과 없음' 저장 성공 후 가입 완료
        - 기존 회원의 재연동(user_id 존재)인 경우 기존 회원 정보 및 검진 데이터 갱신
        """
        user_id = pending.get("user_id") or generate_uuid()
        verified = pending.get("verified_identity", {})

        # 1. 검진 기록 저장
        health_record_data = {
            "record_id": generate_uuid(),
            "user_id": user_id,
            "is_empty_result": is_empty,
            "record": record,
            "references": references,
            "synced_at": current_iso()
        }
        Storage.save_health_record(health_record_data)

        # 2. 정상 회원 생성 또는 갱신
        existing_user = Storage.get_user_by_id(user_id)
        if existing_user:
            existing_user["has_checkup_data"] = not is_empty
            existing_user["updated_at"] = current_iso()
            if verified.get("legal_name"):
                existing_user["name"] = verified.get("legal_name")
            if verified.get("birthdate"):
                existing_user["birthdate"] = verified.get("birthdate")
            if verified.get("phone_no"):
                existing_user["phone_no"] = verified.get("phone_no")
            new_user = Storage.save_user(existing_user)
        else:
            new_user = {
                "user_id": user_id,
                "social_provider": pending["social_provider"],
                "social_uid": pending["social_uid"],
                "name": verified.get("legal_name", "사용자"),
                "birthdate": verified.get("birthdate"),
                "phone_no": verified.get("phone_no"),
                "status": "ACTIVE",
                "has_checkup_data": not is_empty,
                "created_at": current_iso(),
                "updated_at": current_iso(),
                "agreements": pending.get("agreements", []),
                "ai_personalization_agreed": False  # 가입 시 미선택, 챗봇 첫 진입 시 별도 동의
            }
            Storage.save_user(new_user)

        # 3. 가입 진행 계정 상태 업데이트 및 민감 임시 정보 정리
        pending["current_status"] = RegistrationStatus.COMPLETED.value
        pending["verified_identity"] = None
        pending["candiy_session"] = None
        pending["temp_checkup_data"] = None
        Storage.save_pending(pending)

        return {
            "success": True,
            "user_id": user_id,
            "user": new_user,
            "is_empty_result": is_empty,
            "checkup_record": record,
            "status": RegistrationStatus.COMPLETED.value
        }

    # ---------------- 7. Checkup Relink for Existing User ----------------
    def start_checkup_relink(self, user_id: str) -> Dict[str, Any]:
        """
        기존 회원의 검진 결과 재연동 / 다시 불러오기 세션 발급:
        - 기존 회원의 계정 및 기존 기록을 유지하면서 새로운 연동용 registration 세션 발급
        - 12시간 유효시간의 신규 pending 세션을 생성하고 user_id를 연결
        - 기존 본인확인 정보를 복사하거나 is_adult=True를 사전 설정하지 않음
        """
        user = Storage.get_user_by_id(user_id)
        if not user:
            raise ValueError("존재하지 않는 회원입니다.")

        reg_id = generate_uuid()
        now = datetime.now(timezone.utc)
        expires_at = now + timedelta(seconds=Config.PENDING_REGISTRATION_LIFETIME_SECONDS)

        new_pending = {
            "registration_id": reg_id,
            "user_id": user_id,
            "social_provider": user.get("social_provider", "kakao"),
            "social_uid": user.get("social_uid", "dev_user_kakao_001"),
            "current_status": RegistrationStatus.PENDING_REGISTERED.value,
            "created_at": now.isoformat(),
            "expires_at": expires_at.isoformat(),
            "agreements": user.get("agreements", []),
            "verified_identity": None,
            "is_adult": None,
            "candiy_session": None,
            "temp_checkup_data": None
        }
        Storage.save_pending(new_pending)
        return {
            "success": True,
            "registration_id": reg_id,
            "user_id": user_id,
            "expires_at": expires_at.isoformat()
        }

    def retry_save(self, registration_id: str) -> Dict[str, Any]:
        """저장 실패 상태에서의 재시도 (중복 저장 없이 안전하게 재수행)"""
        pending = Storage.get_pending_by_id(registration_id)
        if not pending:
            raise ValueError("가입 진행 세션을 찾을 수 없습니다.")
        if pending.get("current_status") != RegistrationStatus.SAVE_FAILED.value:
            raise ValueError("저장 실패 상태인 경우에만 재시도할 수 있습니다.")

        temp_data = pending.get("temp_checkup_data")
        if not temp_data:
            raise ValueError("재시도할 임시 검진 데이터가 없습니다. 새로 조회해 주세요.")

        is_empty = temp_data.get("is_empty", False)
        record = temp_data.get("record")
        references = temp_data.get("references")

        return self._finalize_registration(pending, is_empty, record, references)

    # ---------------- 7. Cancel / Restart Registration ----------------
    def cancel_registration(self, registration_id: str):
        """가입 중단 또는 처음부터 다시 하기 (불필요한 임시 정보 파기)"""
        Storage.delete_pending(registration_id)

    def update_agreements(self, reg_id: str, new_agreements: List[Dict[str, Any]]) -> Dict[str, Any]:
        """유효한 가입 진행 계정에 추가 동의를 중복 없이 기록한다."""
        pending = Storage.get_pending_by_id(reg_id)
        if not pending or pending.get("current_status") in ("COMPLETED", "CANCELLED", "EXPIRED"):
            raise ValueError("유효한 가입 진행 계정을 찾을 수 없습니다.")
        if datetime.now(timezone.utc) > datetime.fromisoformat(pending["expires_at"]):
            raise ValueError("가입 유효시간이 만료되었습니다.")
        if not isinstance(new_agreements, list):
            raise ValueError("동의 항목 형식이 올바르지 않습니다.")
        allowed = {item.value for item in AgreementType}
        existing = {ag["type"]: ag for ag in pending.get("agreements", [])}
        for agreement in new_agreements:
            if not isinstance(agreement, dict) or agreement.get("type") not in allowed:
                raise ValueError("알 수 없는 동의 항목입니다.")
            kind = agreement["type"]
            if kind not in existing:
                existing[kind] = {
                    "type": kind,
                    "version": agreement.get("version", "2026.12.01"),
                    "agreed_at": current_iso(),
                    "is_valid": True,
                }
        pending["agreements"] = list(existing.values())
        Storage.save_pending(pending)
        return {"agreements": pending["agreements"]}
