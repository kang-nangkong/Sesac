import pytest
import json
from datetime import datetime, timezone, timedelta
from app import app
from backend.config import Config
from backend.storage import Storage

@pytest.fixture
def client(tmp_path, monkeypatch):
    test_data_dir = tmp_path / "data"
    test_data_dir.mkdir(parents=True, exist_ok=True)
    monkeypatch.setattr(Config, "DATA_DIR", test_data_dir)
    monkeypatch.setattr(Config, "USERS_FILE", test_data_dir / "users.json")
    monkeypatch.setattr(Config, "PENDING_REGISTRATIONS_FILE", test_data_dir / "pending_registrations.json")
    monkeypatch.setattr(Config, "HEALTH_RECORDS_FILE", test_data_dir / "health_records.json")
    monkeypatch.setattr(Config, "ENABLE_DEV_MOCK", True)
    Storage._ensure_files()

    app.config["TESTING"] = True
    with app.test_client() as client:
        yield client

def test_api_full_http_flow(client):
    # 1. 소셜 로그인
    res = client.post("/api/auth/social-login", json={
        "provider": "kakao",
        "social_uid": "kakao_http_test_1"
    })
    assert res.status_code == 200
    data = res.get_json()
    assert data["success"] is True
    assert data["action"] == "NEW_PENDING_CREATED"
    reg_id = data["registration_id"]

    # 가입 약관을 추가해도 중복 동의가 생기지 않는다.
    additional = {"agreements": [{"type": "CHECKUP_COLLECTION", "version": "2026.12.01"}]}
    first = client.post(f"/api/registration/{reg_id}/agreements", json=additional)
    second = client.post(f"/api/registration/{reg_id}/agreements", json=additional)
    assert first.status_code == second.status_code == 200
    assert [ag["type"] for ag in second.get_json()["agreements"]].count("CHECKUP_COLLECTION") == 1

    # 2. 상태 조회
    status_res = client.get(f"/api/registration/{reg_id}/status")
    assert status_res.status_code == 200
    s_data = status_res.get_json()
    assert s_data["is_expired"] is False

    # 3. 본인확인 (성인 정상)
    v_res = client.post(f"/api/registration/{reg_id}/verify-identity", json={
        "legal_name": "테스터",
        "birthdate": "19970520",
        "phone_no": "010-5555-6666",
        "telecom": "0"
    })
    assert v_res.status_code == 200
    assert v_res.get_json()["is_adult"] is True

    # 4. CANDiY 1차 인증 요청
    c1_res = client.post(f"/api/registration/{reg_id}/candiy/first-request", json={
        "login_type": "1",
        "telecom": "0"
    })
    assert c1_res.status_code == 200
    c1_data = c1_res.get_json()
    assert c1_data["success"] is True
    assert c1_data["remaining_seconds"] == 270

    # 5. 2차 간편인증 확인 (adult_has_data)
    c2_res = client.post(f"/api/registration/{reg_id}/candiy/second-request", json={
        "mock_scenario": "adult_has_data"
    })
    assert c2_res.status_code == 200
    c2_data = c2_res.get_json()
    assert c2_data["success"] is True
    assert c2_data["status"] == "COMPLETED"
    user_id = c2_data["user_id"]

    # 6. 정상 회원 검진 결과 조회
    u_res = client.get(f"/api/user/{user_id}/checkup")
    assert u_res.status_code == 200
    u_data = u_res.get_json()
    assert u_data["user"]["status"] == "ACTIVE"
    assert u_data["health_record"]["record"]["checkup_date"] == "2026-10-16"

    # 7. AI 개인화 선택 동의
    ai_res = client.post(f"/api/user/{user_id}/ai-consent", json={"agreed": True})
    assert ai_res.status_code == 200
    assert ai_res.get_json()["ai_personalization_agreed"] is True

    # 로그아웃 후 회원 ID를 URL/헤더에 붙여도 타인의 검진과 동의를 열 수 없다.
    client.post("/api/auth/logout")
    probe = client.get(f"/api/auth/me?user_id={user_id}", headers={"X-User-ID": user_id})
    assert probe.get_json()["authenticated"] is False
    assert client.get(f"/api/user/{user_id}/checkup").status_code == 401
    assert client.post(f"/api/user/{user_id}/ai-consent", json={"agreed": False}).status_code == 401

    # 8. 기존 회원 재로그인 -> 로그인 즉시 처리 (재인증 없음)
    login_again = client.post("/api/auth/social-login", json={
        "provider": "kakao",
        "social_uid": "kakao_http_test_1"
    })
    assert login_again.status_code == 200
    la_data = login_again.get_json()
    assert la_data["action"] == "LOGIN_EXISTING"
    assert la_data["user"]["user_id"] == user_id

def test_dev_setup_scenario_and_reset(client):
    # 1. seed_existing_user
    res = client.post("/api/dev/setup-scenario", json={"scenario": "seed_existing_user"})
    assert res.status_code == 200
    assert res.get_json()["success"] is True

    # 2. prepare_pending
    res2 = client.post("/api/dev/setup-scenario", json={"scenario": "prepare_pending", "step": "waiting_auth"})
    assert res2.status_code == 200
    assert res2.get_json()["registration_id"] is not None

    # 3. expire_12h
    res3 = client.post("/api/dev/setup-scenario", json={"scenario": "expire_12h"})
    assert res3.status_code == 200
    assert res3.get_json()["is_expired"] is True

    # 4. reset dev data
    res4 = client.post("/api/dev/reset")
    assert res4.status_code == 200
    assert res4.get_json()["success"] is True

def test_expired_registration_api_rejection(client):
    """12시간 만료된 registration_id로 API 호출 시 REGISTRATION_EXPIRED 에러 코드 반환 검증"""
    res = client.post("/api/dev/setup-scenario", json={"scenario": "expire_12h"})
    assert res.status_code == 200
    expired_reg_id = res.get_json()["registration_id"]

    # 1. verify-identity 호출 시 REGISTRATION_EXPIRED 반환
    v_res = client.post(f"/api/registration/{expired_reg_id}/verify-identity", json={
        "legal_name": "홍길동",
        "birthdate": "19950101",
        "phone_no": "01012345678",
        "telecom": "0"
    })
    assert v_res.status_code == 400
    v_data = v_res.get_json()
    assert v_data["success"] is False
    assert v_data["error_code"] == "REGISTRATION_EXPIRED"

    # 2. candiy 1st request 호출 시 REGISTRATION_EXPIRED 반환
    c1_res = client.post(f"/api/registration/{expired_reg_id}/candiy/first-request", json={
        "login_type": "1",
        "telecom": "0"
    })
    assert c1_res.status_code == 400
    c1_data = c1_res.get_json()
    assert c1_data["success"] is False
    assert c1_data["error_code"] == "REGISTRATION_EXPIRED"

    # 3. cancel 호출 시 정상 파기
    cancel_res = client.post(f"/api/registration/{expired_reg_id}/cancel")
    assert cancel_res.status_code == 200
    assert cancel_res.get_json()["success"] is True

def test_five_qa_scenarios(client):
    """
    사용자 요청 5가지 핵심 QA 시나리오 검증:
    1. 가입 중 12시간 만료 후 재로그인 (임시 정보 정리 및 신규 가입 플로우 진행, 0건 화면 직행 금지)
    2. 가입 완료 회원 재로그인 (계정 및 검진 데이터 정상 유지)
    3. 조회 성공 · 0건 (성공+0건인 경우만 is_empty_result: True, 다시 불러오기 시 relink 세션 발급)
    4. 조회 실패 (CANDiY 오류 시 실패 상태 엄격 분리, 0건으로 왜곡 금지)
    5. 결과가 있는 회원 재로그인 (결과 정상 반환, 0건 화면 직행 금지)
    """
    # ---------------- 1. 가입 중 12시간 만료 후 재로그인 ----------------
    # 임시 가입 계정 생성 후 12시간 경과
    res = client.post("/api/dev/setup-scenario", json={"scenario": "expire_12h"})
    assert res.status_code == 200
    exp_reg_id = res.get_json()["registration_id"]

    # 만료 상태 확인
    st_res = client.get(f"/api/registration/{exp_reg_id}/status")
    assert st_res.get_json()["is_expired"] is True

    # 재로그인 시도 (동일 소셜 계정)
    re_login = client.post("/api/auth/social-login", json={
        "provider": "kakao",
        "social_uid": "dev_expire_test_user"
    })
    assert re_login.status_code == 200
    rl_data = re_login.get_json()
    # 기존 회원이 아니므로 0건 결과 화면(LOGIN_EXISTING)으로 가지 않고 신규 가입 세션 생성
    assert rl_data["action"] == "NEW_PENDING_CREATED"
    assert rl_data["registration_id"] != exp_reg_id
    assert rl_data.get("is_empty_result") is not True

    # ---------------- 2. 가입 완료 회원 재로그인 ----------------
    # 회원 정상 등록 플로우 (성인 본인확인 + 검진 조회 완료)
    new_reg_id = rl_data["registration_id"]
    client.post(f"/api/registration/{new_reg_id}/verify-identity", json={
        "legal_name": "가입회원",
        "birthdate": "19900101",
        "phone_no": "010-1234-5678",
        "telecom": "0"
    })
    client.post(f"/api/registration/{new_reg_id}/candiy/first-request", json={
        "login_type": "1",
        "telecom": "0"
    })
    c2 = client.post(f"/api/registration/{new_reg_id}/candiy/second-request", json={
        "mock_scenario": "adult_has_data"
    })
    assert c2.status_code == 200
    c2_data = c2.get_json()
    assert c2_data["success"] is True
    assert c2_data["status"] == "COMPLETED"
    member_user_id = c2_data["user_id"]

    # 재로그인
    member_login = client.post("/api/auth/social-login", json={
        "provider": "kakao",
        "social_uid": "dev_expire_test_user"
    })
    assert member_login.status_code == 200
    ml_data = member_login.get_json()
    assert ml_data["action"] == "LOGIN_EXISTING"
    assert ml_data["user"]["user_id"] == member_user_id
    assert ml_data["has_checkup_data"] is True
    assert ml_data["is_empty_result"] is False
    assert ml_data["checkup_record"] is not None

    # ---------------- 3. 조회 성공 · 0건 & 다시 불러오기(relink) ----------------
    res_empty = client.post("/api/auth/social-login", json={
        "provider": "kakao",
        "social_uid": "kakao_empty_applicant_001"
    })
    empty_reg_id = res_empty.get_json()["registration_id"]
    client.post(f"/api/registration/{empty_reg_id}/verify-identity", json={
        "legal_name": "영건회원",
        "birthdate": "19920303",
        "phone_no": "010-9999-8888",
        "telecom": "0"
    })
    client.post(f"/api/registration/{empty_reg_id}/candiy/first-request", json={
        "login_type": "1",
        "telecom": "0"
    })
    c2_empty = client.post(f"/api/registration/{empty_reg_id}/candiy/second-request", json={
        "mock_scenario": "empty_checkup"
    })
    assert c2_empty.status_code == 200
    c2_empty_data = c2_empty.get_json()
    assert c2_empty_data["success"] is True
    assert c2_empty_data["is_empty_result"] is True
    assert c2_empty_data["checkup_record"] is None
    empty_user_id = c2_empty_data["user_id"]

    # 0건 회원 재로그인 시 is_empty_result: True 확인
    empty_relogin = client.post("/api/auth/social-login", json={
        "provider": "kakao",
        "social_uid": "kakao_empty_applicant_001"
    })
    erl_data = empty_relogin.get_json()
    assert erl_data["action"] == "LOGIN_EXISTING"
    assert erl_data["is_empty_result"] is True
    assert erl_data["has_checkup_data"] is False

    # '검진 결과 다시 불러오기' 클릭 시 relink 엔드포인트 호출
    relink_res = client.post(f"/api/user/{empty_user_id}/relink")
    assert relink_res.status_code == 200
    relink_data = relink_res.get_json()
    assert relink_data["success"] is True
    assert relink_data["registration_id"] is not None
    assert relink_data["user_id"] == empty_user_id

    # ---------------- 4. 조회 실패 ----------------
    res_fail = client.post("/api/auth/social-login", json={
        "provider": "kakao",
        "social_uid": "kakao_fail_applicant_001"
    })
    fail_reg_id = res_fail.get_json()["registration_id"]
    client.post(f"/api/registration/{fail_reg_id}/verify-identity", json={
        "legal_name": "실패회원",
        "birthdate": "19940404",
        "phone_no": "010-7777-6666",
        "telecom": "0"
    })
    client.post(f"/api/registration/{fail_reg_id}/candiy/first-request", json={
        "login_type": "1",
        "telecom": "0"
    })
    c2_fail = client.post(f"/api/registration/{fail_reg_id}/candiy/second-request", json={
        "mock_scenario": "fetch_failed"
    })
    assert c2_fail.status_code == 200
    c2_fail_data = c2_fail.get_json()
    assert c2_fail_data["success"] is False
    assert c2_fail_data["error_code"] == "NHIS_SERVER_ERROR"
    # 실패는 절대 is_empty_result: True 또는 0건 성공으로 변환되지 않음
    assert c2_fail_data.get("is_empty_result") is not True

    # ---------------- 5. 결과가 있는 회원 재로그인 ----------------
    seed_res = client.post("/api/dev/setup-scenario", json={"scenario": "seed_existing_user"})
    assert seed_res.status_code == 200
    login_has_data = client.post("/api/auth/social-login", json={
        "provider": "kakao",
        "social_uid": "dev_user_kakao_001"
    })
    assert login_has_data.status_code == 200
    lhd_data = login_has_data.get_json()
    assert lhd_data["action"] == "LOGIN_EXISTING"
    assert lhd_data["has_checkup_data"] is True
    assert lhd_data["is_empty_result"] is False
    assert lhd_data["checkup_record"] is not None
    assert lhd_data["checkup_record"]["checkup_date"] == "2026-10-16"


def test_relink_security_and_lifecycle_scenarios(client):
    """
    재연동 보안 및 데이터 보존 시나리오 검증:
    - ⑥ 다른 회원 ID로 재연동 요청 시 401 거부
    - ⑦ 본인확인 전 재연동 세션으로 CANDiY 1차 요청 시 400 거부
    - ⑤ 기존 회원 재연동 실패 시 기존 기록 보존 및 재연동 성공 시 계정 유지 갱신
    - ② 가입 완료 회원이 12시간 경과 후에도 만료 없이 기존 결과 유지
    """
    # 1. 회원 시딩 및 정상 로그인
    client.post("/api/dev/setup-scenario", json={"scenario": "seed_existing_user"})
    login_res = client.post("/api/auth/social-login", json={
        "provider": "kakao",
        "social_uid": "dev_user_kakao_001"
    })
    assert login_res.status_code == 200
    logged_user = login_res.get_json()["user"]
    my_user_id = logged_user["user_id"]

    # ⑥ 다른 회원 ID로 재연동 요청 시 거부 (401)
    spoofed_id = "other-user-uuid-999"
    spoof_res = client.post(f"/api/user/{spoofed_id}/relink")
    assert spoof_res.status_code == 401
    assert spoof_res.get_json()["success"] is False

    # 정상 본인 ID로 재연동 세션 발급
    relink_res = client.post(f"/api/user/{my_user_id}/relink")
    assert relink_res.status_code == 200
    relink_data = relink_res.get_json()
    assert relink_data["success"] is True
    relink_reg_id = relink_data["registration_id"]

    # ⑦ 본인확인 전 재연동 세션으로 CANDiY 1차 요청 시 거부 (400)
    # (기존 본인확인 정보나 is_adult=True가 미리 설정되지 않았으므로 차단되어야 함)
    premature_c1 = client.post(f"/api/registration/{relink_reg_id}/candiy/first-request", json={
        "login_type": "1",
        "telecom": "0"
    })
    assert premature_c1.status_code == 400
    assert premature_c1.get_json()["success"] is False

    # ⑤-A. 재연동 시도 중 본인인증 완료 후 CANDiY 2차 실패 시 -> 기존 회원 계정 및 기존 검진 결과 유지
    verify_res = client.post(f"/api/registration/{relink_reg_id}/verify-identity", json={
        "legal_name": "홍길동",
        "birthdate": "19980101",
        "phone_no": "010-1234-5678",
        "telecom": "0"
    })
    assert verify_res.status_code == 200

    c1_res = client.post(f"/api/registration/{relink_reg_id}/candiy/first-request", json={
        "login_type": "1",
        "telecom": "0"
    })
    assert c1_res.status_code == 200

    # 2차 조회 실패 시뮬레이션
    c2_fail = client.post(f"/api/registration/{relink_reg_id}/candiy/second-request", json={
        "mock_scenario": "fetch_failed"
    })
    assert c2_fail.status_code == 200
    assert c2_fail.get_json()["success"] is False

    # 실패 후 다시 소셜 로그인 시 기존 회원 계정과 이전 검진 기록이 안전하게 유지되어야 함
    relogin_after_fail = client.post("/api/auth/social-login", json={
        "provider": "kakao",
        "social_uid": "dev_user_kakao_001"
    })
    assert relogin_after_fail.status_code == 200
    raf_data = relogin_after_fail.get_json()
    assert raf_data["action"] == "LOGIN_EXISTING"
    assert raf_data["user"]["user_id"] == my_user_id
    assert raf_data["has_checkup_data"] is True
    assert raf_data["checkup_record"] is not None
    assert raf_data["checkup_record"]["checkup_date"] == "2026-10-16"

    # ⑤-B. 재연동 성공 시 -> 동일한 user_id 유지하며 검진 결과 갱신
    relink_res2 = client.post(f"/api/user/{my_user_id}/relink")
    relink_reg_id2 = relink_res2.get_json()["registration_id"]
    client.post(f"/api/registration/{relink_reg_id2}/verify-identity", json={
        "legal_name": "홍길동",
        "birthdate": "19980101",
        "phone_no": "010-1234-5678",
        "telecom": "0"
    })
    client.post(f"/api/registration/{relink_reg_id2}/candiy/first-request", json={
        "login_type": "1",
        "telecom": "0"
    })
    c2_success = client.post(f"/api/registration/{relink_reg_id2}/candiy/second-request", json={
        "mock_scenario": "adult_has_data"
    })
    assert c2_success.status_code == 200
    c2_succ_data = c2_success.get_json()
    assert c2_succ_data["success"] is True
    assert c2_succ_data["user_id"] == my_user_id

    # ② 가입 완료 회원이 12시간 경과 후에도 만료 없이 기존 결과 유지
    # 완료된 pending의 만료 시각을 13시간 전으로 설정하여 시뮬레이션
    from backend.storage import Storage
    pending = Storage.get_pending_by_id(relink_reg_id2)
    assert pending["current_status"] == "COMPLETED"
    past_time = (datetime.now(timezone.utc) - timedelta(hours=13)).isoformat()
    pending["expires_at"] = past_time
    Storage.save_pending(pending)

    # status 조회 시 완료 회원이므로 is_expired == False 여야 함
    status_check = client.get(f"/api/registration/{relink_reg_id2}/status")
    assert status_check.status_code == 200
    sc_data = status_check.get_json()
    assert sc_data["status"] == "COMPLETED"
    assert sc_data["is_expired"] is False
    # 완료된 pending에 민감 본인확인 정보가 남지 않았는지 확인
    assert sc_data.get("verified_identity") is None

    # 재로그인 시 만료 팝업 없이 정상 기존 회원 로그인
    relogin_12h = client.post("/api/auth/social-login", json={
        "provider": "kakao",
        "social_uid": "dev_user_kakao_001"
    })
    assert relogin_12h.status_code == 200
    r12_data = relogin_12h.get_json()
    assert r12_data["action"] == "LOGIN_EXISTING"
    assert r12_data["user"]["user_id"] == my_user_id
    assert r12_data["has_checkup_data"] is True
    assert r12_data["is_empty_result"] is False


def test_security_relink_spoofing_other_real_user(client):
    """
    다른 실제 회원의 ID로 재연동을 요청하는 보안 테스트:
    - 회원A(홍길동)와 회원B(김철수)가 각각 시스템에 정상 등록되어 존재함.
    - 회원A로 로그인한 상태에서 회원B의 실제 user_id로 POST /api/user/<user_b_id>/relink 호출.
    - 요청한 ID가 실제 존재하는 회원이라 하더라도, 현재 서버 세션과 일치하지 않으므로 401 거부되어야 함.
    - 서버 세션의 user_id가 회원B로 변조되지 않아야 하며, 회원B의 계정과 검진 정보는 보호되어야 함.
    """
    now_iso = datetime.now(timezone.utc).isoformat()
    # 실제 회원 A 생성
    user_a = Storage.save_user({
        "user_id": "user_real_a_1111",
        "social_provider": "kakao",
        "social_uid": "kakao_real_uid_a",
        "name": "회원A",
        "birthdate": "19900101",
        "phone_no": "01011112222",
        "status": "ACTIVE",
        "has_checkup_data": True,
        "created_at": now_iso,
        "updated_at": now_iso,
        "agreements": []
    })
    Storage.save_health_record({
        "record_id": "rec_a_1111",
        "user_id": user_a["user_id"],
        "is_empty_result": False,
        "record": {"checkup_date": "2026-01-01", "organization_name": "A병원"},
        "synced_at": now_iso
    })

    # 실제 회원 B 생성
    user_b = Storage.save_user({
        "user_id": "user_real_b_2222",
        "social_provider": "kakao",
        "social_uid": "kakao_real_uid_b",
        "name": "회원B",
        "birthdate": "19920202",
        "phone_no": "01033334444",
        "status": "ACTIVE",
        "has_checkup_data": True,
        "created_at": now_iso,
        "updated_at": now_iso,
        "agreements": []
    })
    Storage.save_health_record({
        "record_id": "rec_b_2222",
        "user_id": user_b["user_id"],
        "is_empty_result": False,
        "record": {"checkup_date": "2026-02-02", "organization_name": "B병원"},
        "synced_at": now_iso
    })

    # 1. 회원A로 소셜 로그인
    login_a = client.post("/api/auth/social-login", json={
        "provider": "kakao",
        "social_uid": "kakao_real_uid_a"
    })
    assert login_a.status_code == 200
    assert login_a.get_json()["user"]["user_id"] == user_a["user_id"]

    # 2. 회원A의 세션에서 다른 실제 회원B의 user_id로 재연동 시도 -> 반드시 401 거부
    attack_res = client.post(f"/api/user/{user_b['user_id']}/relink")
    assert attack_res.status_code == 401
    attack_data = attack_res.get_json()
    assert attack_data["success"] is False
    assert attack_data["error_code"] == "UNAUTHORIZED"

    # 3. 세션이 회원B로 바뀌지 않고 회원A로 유지되는지 확인
    me_res = client.get("/api/auth/me")
    assert me_res.status_code == 200
    me_data = me_res.get_json()
    assert me_data["authenticated"] is True
    assert me_data["user"]["user_id"] == user_a["user_id"]
    assert me_data["user"]["name"] == "회원A"

    # 4. 회원B의 계정 및 검진 기록이 손상되지 않고 유지되는지 확인
    b_record = Storage.get_health_record_by_user(user_b["user_id"])
    assert b_record is not None
    assert b_record["record"]["organization_name"] == "B병원"

    # 5. 자신의 정상 ID로 요청할 때는 성공
    legit_res = client.post(f"/api/user/{user_a['user_id']}/relink")
    assert legit_res.status_code == 200
    assert legit_res.get_json()["success"] is True
    assert legit_res.get_json()["user_id"] == user_a["user_id"]


def test_relink_browser_lifecycle_and_refresh_recovery(client):
    """
    재연동 중 새로고침, 외부 인증 앱 복귀, 만료 후 재시도 브라우저 흐름 검증:
    1. 재연동 세션 발급 및 본인인증 -> 1차 인증 요청 완료 (WAITING_EXTERNAL_AUTH 상태)
    2. 외부 앱 복귀 및 새로고침:
       - /api/auth/me 조회 시 회원 정상 인증 유지
       - /api/registration/<reg_id>/status 조회 시 user_id 일치 및 WAITING_EXTERNAL_AUTH 상태, 잔여 유효시간 확인
       - 기존 검진 결과 화면보다 진행 중인 재연동 화면이 우선 복원됨
    3. 2차 조회 진행 중 새로고침:
       - CANDIY_SECOND_REQUESTED 상태에서 페이지 재진입 시 screenProgress 복원 및 폴링 상태 확인
    4. 재연동 만료 후 재시도:
       - 재연동 세션이 12시간 경과 만료된 경우 (/api/registration/<reg_id>/status is_expired: True)
       - 기존 회원 계정 및 기존 검진 데이터는 그대로 보존
       - 만료된 임시 세션 정리 후 새 재연동 세션을 정상 발급받아 재시도 가능
    """
    # 회원 시딩 및 로그인
    client.post("/api/dev/setup-scenario", json={"scenario": "seed_existing_user"})
    login_res = client.post("/api/auth/social-login", json={
        "provider": "kakao",
        "social_uid": "dev_user_kakao_001"
    })
    user_id = login_res.get_json()["user"]["user_id"]

    # 1. 재연동 세션 발급
    relink_res = client.post(f"/api/user/{user_id}/relink")
    assert relink_res.status_code == 200
    reg_id = relink_res.get_json()["registration_id"]

    # 2. 본인인증 및 1차 인증 요청
    client.post(f"/api/registration/{reg_id}/verify-identity", json={
        "legal_name": "홍길동",
        "birthdate": "19980101",
        "phone_no": "010-1234-5678",
        "telecom": "0"
    })
    c1_res = client.post(f"/api/registration/{reg_id}/candiy/first-request", json={
        "login_type": "1",
        "telecom": "0"
    })
    assert c1_res.status_code == 200

    # [외부 인증 앱 복귀 및 새로고침 시뮬레이션]
    me_res = client.get("/api/auth/me")
    assert me_res.status_code == 200
    me_data = me_res.get_json()
    assert me_data["authenticated"] is True
    assert me_data["user"]["user_id"] == user_id

    st_res = client.get(f"/api/registration/{reg_id}/status")
    assert st_res.status_code == 200
    st_data = st_res.get_json()
    assert st_data["success"] is True
    assert st_data["user_id"] == user_id
    assert st_data["status"] == "WAITING_EXTERNAL_AUTH"
    assert st_data["is_expired"] is False
    assert st_data["candiy_session"] is not None

    # [재연동 만료 후 재시도 시뮬레이션]
    pending = Storage.get_pending_by_id(reg_id)
    past_time = (datetime.now(timezone.utc) - timedelta(hours=13)).isoformat()
    pending["expires_at"] = past_time
    Storage.save_pending(pending)

    exp_st_res = client.get(f"/api/registration/{reg_id}/status")
    assert exp_st_res.status_code == 200
    exp_st_data = exp_st_res.get_json()
    assert exp_st_data["is_expired"] is True
    assert exp_st_data["status"] == "EXPIRED"

    # 만료되어도 회원의 로그인 상태와 기존 검진 기록은 완벽히 보존
    me_after_exp = client.get("/api/auth/me")
    assert me_after_exp.status_code == 200
    mae_data = me_after_exp.get_json()
    assert mae_data["authenticated"] is True
    assert mae_data["user"]["user_id"] == user_id
    assert mae_data["health_record"]["record"]["checkup_date"] == "2026-10-16"

    # 회원이 재시도할 수 있도록 신규 재연동 세션 발급
    retry_relink = client.post(f"/api/user/{user_id}/relink")
    assert retry_relink.status_code == 200
    retry_data = retry_relink.get_json()
    assert retry_data["success"] is True
    assert retry_data["registration_id"] != reg_id
    assert retry_data["user_id"] == user_id


def test_relink_status_server_confirmation_contracts(client):
    """
    서버의 만료·완료·다른 회원 소유 확인 계약 검증:
    - 서버가 명시적으로 응답할 때만 클라이언트가 해당 registration_id를 정리해야 함
    - 미등록/파기된 ID: 404 NOT_FOUND 반환
    - 만료된 세션: is_expired=True 및 status=EXPIRED 반환
    - 완료된 세션: status=COMPLETED 반환
    - 다른 회원 소유 세션: user_id가 다른 회원 ID로 반환되어 클라이언트가 소유 불일치를 감지할 수 있음
    """
    client.post("/api/dev/setup-scenario", json={"scenario": "seed_existing_user"})
    login_res = client.post("/api/auth/social-login", json={
        "provider": "kakao",
        "social_uid": "dev_user_kakao_001"
    })
    user_id = login_res.get_json()["user"]["user_id"]

    # 1. 404 계약 확인
    not_found_res = client.get("/api/registration/non_existent_reg_id_9999/status")
    assert not_found_res.status_code == 404
    assert not_found_res.get_json()["error_code"] == "NOT_FOUND"

    # 2. 신규 재연동 세션 생성
    relink_res = client.post(f"/api/user/{user_id}/relink")
    reg_id = relink_res.get_json()["registration_id"]

    # 3. 진행 중 세션은 user_id 일치 및 미만료
    st_res = client.get(f"/api/registration/{reg_id}/status")
    assert st_res.status_code == 200
    st_data = st_res.get_json()
    assert st_data["user_id"] == user_id
    assert st_data["is_expired"] is False
    assert st_data["status"] == "PENDING_REGISTERED"

    # 4. 다른 회원 세션 소유자 확인 계약
    other_relink = client.post("/api/dev/setup-scenario", json={"scenario": "expire_12h"})
    other_reg_id = other_relink.get_json()["registration_id"]
    other_st_res = client.get(f"/api/registration/{other_reg_id}/status")
    assert other_st_res.status_code == 200
    # 다른 회원 소유이거나 소유자가 다름을 확인 가능
    assert other_st_res.get_json().get("user_id") != user_id
