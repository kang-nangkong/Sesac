import pytest
import os
import json
from datetime import datetime, timezone, timedelta
from backend.config import Config
from backend.models import RegistrationStatus, AgreementType
from backend.storage import Storage
from backend.service import HaruService
from backend.identity_adapter import calculate_korean_age, MockIdentityAdapter
from backend.candiy_adapter import CandiyAdapter, CandiyError

@pytest.fixture(autouse=True)
def clean_storage(tmp_path, monkeypatch):
    """테스트용 격리된 임시 저장소 설정"""
    test_data_dir = tmp_path / "data"
    test_data_dir.mkdir(parents=True, exist_ok=True)
    monkeypatch.setattr(Config, "DATA_DIR", test_data_dir)
    monkeypatch.setattr(Config, "USERS_FILE", test_data_dir / "users.json")
    monkeypatch.setattr(Config, "PENDING_REGISTRATIONS_FILE", test_data_dir / "pending_registrations.json")
    monkeypatch.setattr(Config, "HEALTH_RECORDS_FILE", test_data_dir / "health_records.json")
    monkeypatch.setattr(Config, "ENABLE_DEV_MOCK", True)
    Storage._ensure_files()

# 1. 만 나이 계산 및 성인 판정 검증
def test_korean_age_calculation():
    # 2010년생은 만 16세 (미성년자)
    age_minor = calculate_korean_age("20100515")
    assert age_minor < 19

    # 1998년생은 만 28세 (성인)
    age_adult = calculate_korean_age("19980101")
    assert age_adult >= 19

# 2. 소셜 로그인 및 중복 가입 정책 검증
def test_social_login_and_no_di_blocking():
    service = HaruService()

    # 1) 카카오 신규 가입 진행 계정 생성
    res1 = service.handle_social_login("kakao", "kakao_user_123")
    assert res1["action"] == "NEW_PENDING_CREATED"
    reg_id_kakao = res1["registration_id"]

    # 2) 동일 카카오 계정 재진입 -> 유효한 가입 진행 계정이므로 이어하기(RESUME)
    res2 = service.handle_social_login("kakao", "kakao_user_123")
    assert res2["action"] == "RESUME_PENDING"
    assert res2["registration_id"] == reg_id_kakao

    # 3) 동일인이 다른 소셜 계정(네이버)으로 신규 가입 시도 -> DI 차단 없이 독립 가입 진행 계정 생성 허용!
    res3 = service.handle_social_login("naver", "naver_user_456")
    assert res3["action"] == "NEW_PENDING_CREATED"
    assert res3["registration_id"] != reg_id_kakao

# 3. 12시간 가입 진행 계정 만료 규칙 검증 (재접속으로 연장 금지)
def test_pending_registration_12h_expiration():
    service = HaruService()
    res = service.handle_social_login("kakao", "kakao_expire_test")
    reg_id = res["registration_id"]

    pending = Storage.get_pending_by_id(reg_id)
    assert pending is not None
    created_at = datetime.fromisoformat(pending["created_at"])
    expires_at = datetime.fromisoformat(pending["expires_at"])
    assert (expires_at - created_at).total_seconds() == 12 * 3600

    # 12시간 경과 시뮬레이션
    past_time = datetime.now(timezone.utc) - timedelta(hours=13)
    pending["expires_at"] = past_time.isoformat()
    Storage.save_pending(pending)

    # 만료 후 조회 시 EXPIRED 처리 및 유효 진행 계정에서 제외
    checked = Storage.get_pending_by_id(reg_id)
    assert checked["current_status"] == "EXPIRED"

    # 동일 소셜 계정 재로그인 시 만료된 계정은 이어하기되지 않고 신규 계정 생성됨
    res_after = service.handle_social_login("kakao", "kakao_expire_test")
    assert res_after["action"] == "NEW_PENDING_CREATED"
    assert res_after["registration_id"] != reg_id

# 4. 미성년자 판정 및 CANDiY 요청 차단 검증
def test_minor_rejection():
    service = HaruService()
    res = service.handle_social_login("kakao", "kakao_minor_test")
    reg_id = res["registration_id"]

    # 만 16세 청소년 본인확인 시나리오
    v_res = service.verify_identity_and_check_adult(reg_id, {
        "legal_name": "김청소년",
        "birthdate": "20100515",
        "scenario": "minor"
    })

    assert v_res["is_adult"] is False
    assert v_res["status"] == RegistrationStatus.REJECTED_MINOR.value

    # 미성년자 계정으로 CANDiY 1차 간편인증 요청 시도시 예외 발생 및 차단!
    with pytest.raises(ValueError, match="성인 확인이 완료되지 않은"):
        service.request_candiy_first_auth(reg_id, login_type="1", telecom="0")

# 5. 성인 정상 가입 및 CANDiY 1·2차 연동 전체 성공 흐름 (결과 1건 이상)
def test_adult_full_flow_with_checkup_data():
    service = HaruService()
    res = service.handle_social_login("kakao", "kakao_adult_normal")
    reg_id = res["registration_id"]

    # 1) 본인확인 (성인 정상)
    v_res = service.verify_identity_and_check_adult(reg_id, {
        "legal_name": "홍길동",
        "birthdate": "19980101",
        "phone_no": "010-1234-5678",
        "telecom": "0"
    })
    assert v_res["is_adult"] is True

    # 2) CANDiY 1차 인증 요청
    first_res = service.request_candiy_first_auth(reg_id, login_type="1", telecom="0")
    assert first_res["success"] is True
    assert first_res["remaining_seconds"] == 270

    # 3) 2차 '인증했어요' 확인 및 검진결과 저장
    second_res = service.process_candiy_second_auth(reg_id, mock_scenario="adult_has_data")
    assert second_res["success"] is True
    assert second_res["status"] == RegistrationStatus.COMPLETED.value
    assert second_res["is_empty_result"] is False
    assert second_res["user_id"] is not None

    # 검진결과 파싱 필드 확인 (혈압, 허리둘레 waists/waist 호환 등)
    rec = second_res["checkup_record"]
    assert rec["systolic"] == 134
    assert rec["diastolic"] == 86
    assert rec["waist"] == 84.5
    assert rec["fasting_blood_glucose"] == 112.0

    # 정상 회원으로 전환되었는지 DB 확인
    user = Storage.get_user_by_id(second_res["user_id"])
    assert user["status"] == "ACTIVE"
    assert user["ai_personalization_agreed"] is False  # 가입 시 필수 아님!

    # 기존 정상 회원이 동일 소셜 계정으로 로그인하면 재인증 없이 바로 조회됨
    login_res = service.handle_social_login("kakao", "kakao_adult_normal")
    assert login_res["action"] == "LOGIN_EXISTING"
    assert login_res["user"]["user_id"] == second_res["user_id"]

# 6. 성인 · 조회 성공 0건 (참고치만 존재) 처리 검증
def test_adult_empty_checkup_data():
    service = HaruService()
    res = service.handle_social_login("naver", "naver_empty_test")
    reg_id = res["registration_id"]

    service.verify_identity_and_check_adult(reg_id, {
        "legal_name": "이영희",
        "birthdate": "19950310",
        "phone_no": "010-9999-8888",
        "telecom": "1"
    })
    service.request_candiy_first_auth(reg_id, login_type="6", telecom="1")

    # 2차 조회 성공 0건 시뮬레이션
    second_res = service.process_candiy_second_auth(reg_id, mock_scenario="adult_empty_data")
    assert second_res["success"] is True
    assert second_res["is_empty_result"] is True  # 0건 정상 감지
    assert second_res["status"] == RegistrationStatus.COMPLETED.value

    # 정상 회원 전환 완료 및 0건 상태 저장 확인
    user = Storage.get_user_by_id(second_res["user_id"])
    assert user["status"] == "ACTIVE"
    assert user["has_checkup_data"] is False

# 7. 4분 30초 만료 시 새 1차 요청 필요 및 가입 완료 방지
def test_auth_expired():
    service = HaruService()
    res = service.handle_social_login("kakao", "kakao_expired_test")
    reg_id = res["registration_id"]

    service.verify_identity_and_check_adult(reg_id, {"legal_name": "홍길동", "birthdate": "19980101"})
    service.request_candiy_first_auth(reg_id, login_type="1", telecom="0")

    # 만료 시나리오 2차 호출
    second_res = service.process_candiy_second_auth(reg_id, mock_scenario="auth_expired")
    assert second_res["success"] is False
    assert second_res["error_code"] == "EXPIRED_AUTH"
    assert second_res["requires_new_first_request"] is True

    # 가입 미완료 확인 (정상 회원 생성되지 않음)
    pending = Storage.get_pending_by_id(reg_id)
    assert pending["current_status"] != RegistrationStatus.COMPLETED.value

# 8. 조회 실패 시 가입 미완료 유지
def test_fetch_failed_prevents_registration():
    service = HaruService()
    res = service.handle_social_login("kakao", "kakao_fetch_fail_test")
    reg_id = res["registration_id"]

    service.verify_identity_and_check_adult(reg_id, {"legal_name": "홍길동", "birthdate": "19980101"})
    service.request_candiy_first_auth(reg_id, login_type="1", telecom="0")

    second_res = service.process_candiy_second_auth(reg_id, mock_scenario="fetch_failed")
    assert second_res["success"] is False
    assert second_res["error_code"] == "NHIS_SERVER_ERROR"

    # 정상 회원 전환되지 않음
    pending = Storage.get_pending_by_id(reg_id)
    assert pending["current_status"] != RegistrationStatus.COMPLETED.value

# 9. 저장 실패 시 정상 회원 전환 보류 및 중복 없이 재시도 성공
def test_save_failed_and_retry():
    service = HaruService()
    res = service.handle_social_login("kakao", "kakao_save_fail_test")
    reg_id = res["registration_id"]

    service.verify_identity_and_check_adult(reg_id, {"legal_name": "홍길동", "birthdate": "19980101"})
    service.request_candiy_first_auth(reg_id, login_type="1", telecom="0")

    # 저장 실패 시뮬레이션
    second_res = service.process_candiy_second_auth(reg_id, mock_scenario="save_failed")
    assert second_res["success"] is False
    assert second_res["error_code"] == "SAVE_FAILED"

    # 저장 실패 상태 확인
    pending = Storage.get_pending_by_id(reg_id)
    assert pending["current_status"] == RegistrationStatus.SAVE_FAILED.value

    # 재시도 수행
    retry_res = service.retry_save(reg_id)
    assert retry_res["success"] is True
    assert retry_res["status"] == RegistrationStatus.COMPLETED.value

    user = Storage.get_user_by_id(retry_res["user_id"])
    assert user["status"] == "ACTIVE"

# 10. 허리둘레 waists vs waist 필드 호환성 검증
def test_waist_field_compatibility():
    adapter = CandiyAdapter()

    # Case A: 공식 명세 waists
    data_a = {
        "overviewList": [{"checkupDate": "2026.10.16", "waists": "82.5", "bloodPressure": "120/80"}],
        "resultList": [{"checkupDate": "2026.10.16"}]
    }
    parsed_a = adapter.parse_and_standardize_checkup(data_a)
    assert parsed_a["record"]["waist"] == 82.5

    # Case B: 내부 시트 샘플 waist
    data_b = {
        "overviewList": [{"checkupDate": "2026.10.16", "waist": "85.0", "bloodPressure": "120/80"}],
        "resultList": [{"checkupDate": "2026.10.16"}]
    }
    parsed_b = adapter.parse_and_standardize_checkup(data_b)
    assert parsed_b["record"]["waist"] == 85.0
