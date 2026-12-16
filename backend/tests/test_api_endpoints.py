import pytest
import json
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

