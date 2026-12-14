import os
import json
from datetime import datetime, timezone
from pathlib import Path
from flask import Flask, render_template, request, jsonify, redirect, url_for, session

from backend.config import Config
from backend.service import HaruService
from backend.storage import Storage
from backend.candiy_adapter import CandiyError

app = Flask(__name__, template_folder="templates", static_folder="static")
app.config["SECRET_KEY"] = Config.SECRET_KEY
app.config["ENV"] = Config.ENV
app.config["DEBUG"] = Config.DEBUG
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
app.config["SESSION_COOKIE_SECURE"] = False

# CORS / Cross-Port Origin Response Headers
ALLOWED_ORIGINS = {
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:3001",
    "http://127.0.0.1:3001",
    "http://localhost:5001",
    "http://127.0.0.1:5001",
}

@app.after_request
def apply_cors_headers(response):
    origin = request.headers.get("Origin")
    if origin in ALLOWED_ORIGINS:
        response.headers["Access-Control-Allow-Origin"] = origin
        response.headers["Access-Control-Allow-Credentials"] = "true"
        response.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization, X-User-ID"
        response.headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, DELETE, OPTIONS"
    return response

service = HaruService()

# ---------------- View Routes ----------------
@app.route("/")
def index():
    """HARU 모바일 웹 메인 애플리케이션 화면"""
    return render_template(
        "index.html",
        env=Config.ENV,
        enable_dev_mock=Config.ENABLE_DEV_MOCK,
        candiy_has_real_key=bool(Config.CANDIY_API_KEY)
    )

# ---------------- Social Login & Account APIs ----------------
@app.route("/api/auth/social-login", methods=["POST"])
def social_login():
    """카카오 / 네이버 소셜 로그인 검증 및 계정 분기"""
    data = request.get_json() or {}
    provider = data.get("provider")
    social_uid = data.get("social_uid")
    agreements = data.get("agreements")

    if not provider or not social_uid:
        return jsonify({"success": False, "error_message": "소셜 제공사 및 고유 식별자가 필요합니다."}), 400

    try:
        result = service.handle_social_login(provider, social_uid, agreements)
        if result.get("action") == "LOGIN_EXISTING" and result.get("user"):
            session["user_id"] = result["user"]["user_id"]
        return jsonify({"success": True, **result})
    except Exception as e:
        return jsonify({"success": False, "error_message": str(e)}), 400

# ---------------- Registration Status & Lifecycle ----------------
@app.route("/api/registration/<reg_id>/status", methods=["GET"])
def get_registration_status(reg_id):
    """가입 진행 계정 상태 조회 (12시간 유효성 포함)"""
    pending = Storage.get_pending_by_id(reg_id)
    if not pending:
        return jsonify({"success": False, "error_code": "NOT_FOUND", "error_message": "가입 진행 계정이 존재하지 않습니다."}), 404

    now = datetime.now(timezone.utc)
    expires_at = datetime.fromisoformat(pending["expires_at"])
    is_expired = (now > expires_at)

    return jsonify({
        "success": True,
        "registration_id": reg_id,
        "status": pending.get("current_status"),
        "expires_at": pending.get("expires_at"),
        "is_expired": is_expired,
        "is_adult": pending.get("is_adult"),
        "verified_identity": pending.get("verified_identity"),
        "candiy_session": {
            "requested_at": pending.get("candiy_session", {}).get("requested_at"),
            "expires_at": pending.get("candiy_session", {}).get("expires_at"),
            "loginTypeLevel": pending.get("candiy_session", {}).get("loginTypeLevel"),
            "retry_count": pending.get("candiy_session", {}).get("retry_count", 0)
        } if pending.get("candiy_session") else None
    })

@app.route("/api/registration/<reg_id>/cancel", methods=["POST"])
def cancel_registration(reg_id):
    """가입 명시적 취소 또는 처음부터 다시 하기 (임시 정보 파기)"""
    service.cancel_registration(reg_id)
    return jsonify({"success": True, "message": "가입 진행 정보가 안전하게 파기되었습니다."})

@app.route("/api/registration/<reg_id>/agreements", methods=["POST"])
def update_registration_agreements(reg_id):
    """가입 진행 중 검진 정보 동의를 추가한다."""
    data = request.get_json() or {}
    try:
        result = service.update_agreements(reg_id, data.get("agreements", []))
        return jsonify({"success": True, **result})
    except ValueError as error:
        return jsonify({"success": False, "error_message": str(error)}), 400

# ---------------- Separate Identity Verification & Adult Check ----------------
@app.route("/api/registration/<reg_id>/verify-identity", methods=["POST"])
def verify_identity(reg_id):
    """별도 본인확인 및 성인 판정 (교체 가능한 어댑터)"""
    data = request.get_json() or {}
    try:
        res = service.verify_identity_and_check_adult(reg_id, data)
        return jsonify(res)
    except Exception as e:
        return jsonify({"success": False, "error_message": str(e)}), 400

# ---------------- CANDiY 1st Auth Request ----------------
@app.route("/api/registration/<reg_id>/candiy/first-request", methods=["POST"])
def candiy_first_request(reg_id):
    """CANDiY 건강검진 1차 간편인증 요청"""
    data = request.get_json() or {}
    login_type = data.get("login_type", "1")  # "1": 카카오톡, "6": 네이버
    telecom = data.get("telecom", "0")        # "0": SKT, "1": KT, "2": LG U+
    phone_no = data.get("phone_no")

    try:
        res = service.request_candiy_first_auth(
            registration_id=reg_id,
            login_type=login_type,
            telecom=telecom,
            phone_no=phone_no
        )
        return jsonify(res)
    except CandiyError as e:
        return jsonify({"success": False, "error_code": e.code, "error_message": e.message, "retryable": e.retryable}), 400
    except Exception as e:
        return jsonify({"success": False, "error_message": str(e)}), 400

# ---------------- CANDiY 2nd Auth & Result Fetch ----------------
@app.route("/api/registration/<reg_id>/candiy/second-request", methods=["POST"])
def candiy_second_request(reg_id):
    """'인증했어요' 클릭 시 서버 2차 확인 및 검진결과 조회/저장"""
    data = request.get_json() or {}
    mock_scenario = None
    if Config.ENABLE_DEV_MOCK:
        mock_scenario = data.get("mock_scenario")

    try:
        res = service.process_candiy_second_auth(
            registration_id=reg_id,
            mock_scenario=mock_scenario
        )
        if res.get("success") and res.get("user_id"):
            session["user_id"] = res["user_id"]
        return jsonify(res)
    except Exception as e:
        return jsonify({"success": False, "error_message": str(e)}), 400

# ---------------- Retry Failed Save ----------------
@app.route("/api/registration/<reg_id>/retry-save", methods=["POST"])
def retry_save(reg_id):
    """저장 실패 시 안전한 재시도"""
    try:
        res = service.retry_save(reg_id)
        if res.get("success") and res.get("user_id"):
            session["user_id"] = res["user_id"]
        return jsonify(res)
    except Exception as e:
        return jsonify({"success": False, "error_message": str(e)}), 400

# ---------------- User Health Data & Session ----------------
@app.route("/api/auth/me", methods=["GET"])
def get_current_user():
    """로그인 세션의 사용자만 조회한다."""
    user_id = session.get("user_id")
    if not user_id:
        return jsonify({"authenticated": False, "user": None}), 200

    user = Storage.get_user_by_id(user_id)
    if not user:
        session.pop("user_id", None)
        return jsonify({"authenticated": False, "user": None}), 200

    record_data = Storage.get_health_record_by_user(user_id)
    return jsonify({
        "authenticated": True,
        "user": user,
        "health_record": record_data
    })

@app.route("/api/auth/logout", methods=["POST"])
def logout():
    """로그아웃"""
    session.pop("user_id", None)
    return jsonify({"success": True})

@app.route("/api/user/<user_id>/checkup", methods=["GET"])
def get_user_checkup(user_id):
    """정상 회원의 저장된 건강검진 결과 조회"""
    if session.get("user_id") != user_id:
        return jsonify({"success": False, "error_message": "로그인이 필요합니다."}), 401
    user = Storage.get_user_by_id(user_id)
    if not user:
        return jsonify({"success": False, "error_message": "회원을 찾을 수 없습니다."}), 404

    record_data = Storage.get_health_record_by_user(user_id)
    return jsonify({
        "success": True,
        "user": user,
        "health_record": record_data
    })

@app.route("/api/user/<user_id>/ai-consent", methods=["POST"])
def consent_ai_personalization(user_id):
    """챗봇 첫 진입 시 [선택] AI 맞춤 답변 동의 처리"""
    if session.get("user_id") != user_id:
        return jsonify({"success": False, "error_message": "로그인이 필요합니다."}), 401
    user = Storage.get_user_by_id(user_id)
    if not user:
        return jsonify({"success": False, "error_message": "회원을 찾을 수 없습니다."}), 404

    data = request.get_json() or {}
    agreed = data.get("agreed", False)
    user["ai_personalization_agreed"] = bool(agreed)
    Storage.save_user(user)

    return jsonify({"success": True, "ai_personalization_agreed": user["ai_personalization_agreed"]})

# ---------------- Development Mock Scenario Presets API ----------------
@app.route("/api/dev/reset-user", methods=["POST"])
def dev_reset_single_user():
    """개발 환경 전용: 현재 로그인된 단일 사용자의 계정 및 검진 데이터 초기화 (다른 사용자 데이터 보존)"""
    # 1. 프로덕션 가드: 개발 환경 플래그 검증 (운영 환경 철저 차단)
    is_dev_enabled = (
        Config.ENABLE_DEV_MOCK or
        Config.ENV == "development" or
        os.environ.get("FLASK_ENV") == "development" or
        os.environ.get("ENABLE_DEV_RESET") == "true"
    )
    if not is_dev_enabled:
        return jsonify({
            "success": False,
            "error_code": "FORBIDDEN_IN_PRODUCTION",
            "error_message": "프로덕션 환경에서는 회원 초기화 기능을 사용할 수 없습니다."
        }), 403

    # 2. 현재 로그인된 사용자 식별 (세션 우선, 프록시 헤더/바디 보조)
    user_id = session.get("user_id")

    if not user_id:
        return jsonify({
            "success": False,
            "error_code": "UNAUTHORIZED",
            "error_message": "초기화할 사용자 세션을 찾을 수 없습니다."
        }), 401

    target_user = Storage.get_user_by_id(user_id)
    if not target_user:
        session.pop("user_id", None)
        return jsonify({
            "success": True,
            "message": "이미 존재하지 않는 사용자입니다.",
            "reset_user_id": user_id
        }), 200

    # 3. 오직 현재 사용자의 데이터만 선별 삭제 (다른 회원 및 전체 DB 영향 없음)
    social_provider = target_user.get("social_provider")
    social_uid = target_user.get("social_uid")

    Storage.delete_user(user_id)
    Storage.delete_health_record_by_user(user_id)
    if social_provider and social_uid:
        Storage.delete_pending_by_social(social_provider, social_uid)

    # 4. 세션 정리
    session.pop("user_id", None)
    session.clear()

    return jsonify({
        "success": True,
        "message": f"회원({target_user.get('name', '사용자')})님의 프로젝트 데이터가 안전하게 초기화되었습니다.",
        "reset_user_id": user_id
    }), 200

@app.route("/api/dev/reset", methods=["POST"])
def dev_reset_storage():
    """개발 환경 전용: 데이터 초기화"""
    if not Config.ENABLE_DEV_MOCK:
        return jsonify({"error": "Forbidden in production"}), 403
    for path in [Config.USERS_FILE, Config.PENDING_REGISTRATIONS_FILE, Config.HEALTH_RECORDS_FILE]:
        if path.exists():
            with open(path, "w", encoding="utf-8") as f:
                json.dump({}, f, ensure_ascii=False, indent=2)
    return jsonify({"success": True, "message": "Storage reset completed"})

if __name__ == "__main__":
    mode_str = "Mock Mode (ENABLE_DEV_MOCK=True)" if Config.ENABLE_DEV_MOCK else "Real API Mode (CANDiY Real Connected)"
    key_str = "Configured" if Config.CANDIY_API_KEY else "Missing"
    print("=" * 60)
    print(f"[*] HARU Backend Server Starting...")
    print(f"[*] Environment   : {Config.ENV}")
    print(f"[*] Mode          : {mode_str}")
    print(f"[*] CANDiY API Key: {key_str}")
    print(f"[*] Port          : 5001")
    print("=" * 60)
    app.run(host="0.0.0.0", port=5001, debug=Config.DEBUG)
