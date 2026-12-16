import os
import json
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, Any, List, Optional
from backend.config import Config

file_lock = threading.Lock()

class Storage:
    @staticmethod
    def _ensure_files():
        Config.DATA_DIR.mkdir(parents=True, exist_ok=True)
        for filepath in [Config.USERS_FILE, Config.PENDING_REGISTRATIONS_FILE, Config.HEALTH_RECORDS_FILE]:
            if not filepath.exists():
                with open(filepath, "w", encoding="utf-8") as f:
                    json.dump({}, f, ensure_ascii=False, indent=2)

    @classmethod
    def _read_json(cls, filepath: Path) -> Dict[str, Any]:
        cls._ensure_files()
        try:
            with open(filepath, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            return {}

    @classmethod
    def _write_json(cls, filepath: Path, data: Dict[str, Any]):
        cls._ensure_files()
        temp_path = filepath.with_suffix(".tmp")
        with open(temp_path, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
        os.replace(temp_path, filepath)

    # ---------------- User Operations ----------------
    @classmethod
    def get_user_by_id(cls, user_id: str) -> Optional[Dict[str, Any]]:
        with file_lock:
            users = cls._read_json(Config.USERS_FILE)
            return users.get(user_id)

    @classmethod
    def get_user_by_social(cls, provider: str, social_uid: str) -> Optional[Dict[str, Any]]:
        with file_lock:
            users = cls._read_json(Config.USERS_FILE)
            for u in users.values():
                if u.get("social_provider") == provider and u.get("social_uid") == social_uid:
                    if u.get("status") == "ACTIVE":
                        return u
            return None

    @classmethod
    def save_user(cls, user_data: Dict[str, Any]) -> Dict[str, Any]:
        with file_lock:
            users = cls._read_json(Config.USERS_FILE)
            user_id = user_data["user_id"]
            users[user_id] = user_data
            cls._write_json(Config.USERS_FILE, users)
            return user_data

    @classmethod
    def delete_user(cls, user_id: str) -> bool:
        """단일 사용자의 정보만 삭제 (다른 사용자 데이터 보존)"""
        with file_lock:
            users = cls._read_json(Config.USERS_FILE)
            if user_id in users:
                del users[user_id]
                cls._write_json(Config.USERS_FILE, users)
                return True
            return False

    # ---------------- Pending Registration Operations ----------------
    @classmethod
    def get_pending_by_id(cls, registration_id: str) -> Optional[Dict[str, Any]]:
        with file_lock:
            pendings = cls._read_json(Config.PENDING_REGISTRATIONS_FILE)
            reg = pendings.get(registration_id)
            if not reg:
                return None
            # Check 12-hour expiration (이미 완료된 회원의 pending 기록은 EXPIRED로 덮어쓰지 않음)
            now = datetime.now(timezone.utc)
            expires_at = datetime.fromisoformat(reg["expires_at"])
            if reg.get("current_status") != "COMPLETED" and now > expires_at:
                reg["current_status"] = "EXPIRED"
                cls._write_json(Config.PENDING_REGISTRATIONS_FILE, pendings)
                return reg
            return reg

    @classmethod
    def get_pending_by_social(cls, provider: str, social_uid: str) -> Optional[Dict[str, Any]]:
        with file_lock:
            pendings = cls._read_json(Config.PENDING_REGISTRATIONS_FILE)
            now = datetime.now(timezone.utc)
            valid_reg = None
            for reg in pendings.values():
                if reg.get("social_provider") == provider and reg.get("social_uid") == social_uid:
                    exp_str = reg.get("expires_at")
                    if exp_str:
                        try:
                            expires_at = datetime.fromisoformat(exp_str)
                            if now > expires_at:
                                continue
                        except Exception:
                            pass
                    if reg.get("current_status") not in ["COMPLETED", "EXPIRED", "CANCELLED"]:
                        valid_reg = reg
                        break
            return valid_reg

    @classmethod
    def save_pending(cls, reg_data: Dict[str, Any]) -> Dict[str, Any]:
        with file_lock:
            pendings = cls._read_json(Config.PENDING_REGISTRATIONS_FILE)
            registration_id = reg_data["registration_id"]
            pendings[registration_id] = reg_data
            cls._write_json(Config.PENDING_REGISTRATIONS_FILE, pendings)
            return reg_data

    @classmethod
    def delete_pending(cls, registration_id: str):
        with file_lock:
            pendings = cls._read_json(Config.PENDING_REGISTRATIONS_FILE)
            if registration_id in pendings:
                del pendings[registration_id]
                cls._write_json(Config.PENDING_REGISTRATIONS_FILE, pendings)

    @classmethod
    def delete_pending_by_social(cls, provider: str, social_uid: str) -> int:
        """특정 소셜 계정에 연결된 임시 가입 데이터 삭제"""
        with file_lock:
            pendings = cls._read_json(Config.PENDING_REGISTRATIONS_FILE)
            deleted_count = 0
            to_delete = [
                reg_id for reg_id, reg in pendings.items()
                if reg.get("social_provider") == provider and reg.get("social_uid") == social_uid
            ]
            for reg_id in to_delete:
                del pendings[reg_id]
                deleted_count += 1
            if deleted_count > 0:
                cls._write_json(Config.PENDING_REGISTRATIONS_FILE, pendings)
            return deleted_count

    # ---------------- Health Record Operations ----------------
    @classmethod
    def get_health_record_by_user(cls, user_id: str) -> Optional[Dict[str, Any]]:
        with file_lock:
            records = cls._read_json(Config.HEALTH_RECORDS_FILE)
            return records.get(user_id)

    @classmethod
    def save_health_record(cls, record_data: Dict[str, Any]) -> Dict[str, Any]:
        with file_lock:
            records = cls._read_json(Config.HEALTH_RECORDS_FILE)
            user_id = record_data["user_id"]
            records[user_id] = record_data
            cls._write_json(Config.HEALTH_RECORDS_FILE, records)
            return record_data

    @classmethod
    def delete_health_record_by_user(cls, user_id: str) -> bool:
        """단일 사용자의 건강검진 기록만 삭제 (다른 사용자 검진 데이터 보존)"""
        with file_lock:
            records = cls._read_json(Config.HEALTH_RECORDS_FILE)
            if user_id in records:
                del records[user_id]
                cls._write_json(Config.HEALTH_RECORDS_FILE, records)
                return True
            return False
