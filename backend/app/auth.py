import logging
import os
import secrets
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone

from fastapi import Depends, HTTPException, Security
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

logger = logging.getLogger("app")
_security = HTTPBearer(auto_error=False)

DATA_DIR = os.getenv("DATA_DIR", "/app/data")
DB_PATH = os.path.join(DATA_DIR, "keys.db")


# ── Database ────────────────────────────────────────────────────────────────────

@contextmanager
def _db():
    os.makedirs(DATA_DIR, exist_ok=True)
    conn = sqlite3.connect(DB_PATH, timeout=30)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA busy_timeout=30000")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db() -> None:
    with _db() as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS api_keys (
                id         TEXT PRIMARY KEY,
                name       TEXT NOT NULL,
                key        TEXT UNIQUE NOT NULL,
                role       TEXT NOT NULL,
                created_at TEXT NOT NULL,
                revoked    INTEGER NOT NULL DEFAULT 0
            )
        """)
        conn.execute("""
            CREATE TABLE IF NOT EXISTS model_config (
                name    TEXT PRIMARY KEY,
                enabled INTEGER NOT NULL DEFAULT 1
            )
        """)


# ── Key store ───────────────────────────────────────────────────────────────────

def lookup_key(key: str) -> dict | None:
    with _db() as conn:
        row = conn.execute(
            "SELECT * FROM api_keys WHERE key = ? AND revoked = 0", (key,)
        ).fetchone()
    return dict(row) if row else None


# ── FastAPI dependencies ────────────────────────────────────────────────────────

async def get_current_user(
    creds: HTTPAuthorizationCredentials | None = Security(_security),
) -> dict:
    if not creds:
        raise HTTPException(status_code=401, detail="Access key required")
    entry = lookup_key(creds.credentials)
    if not entry:
        raise HTTPException(status_code=401, detail="Invalid or revoked access key")
    return entry


async def require_admin(user: dict = Depends(get_current_user)) -> dict:
    if user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Admin role required")
    return user


async def require_user(user: dict = Depends(get_current_user)) -> dict:
    return user  # any valid key (admin or user) passes


# ── Key management helpers ──────────────────────────────────────────────────────

def create_key(name: str, role: str) -> dict:
    entry = {
        "id": str(uuid.uuid4()),
        "name": name,
        "key": f"sk-{secrets.token_hex(24)}",
        "role": role,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "revoked": False,
    }
    with _db() as conn:
        conn.execute(
            "INSERT INTO api_keys (id, name, key, role, created_at, revoked) VALUES (?, ?, ?, ?, ?, 0)",
            (entry["id"], entry["name"], entry["key"], entry["role"], entry["created_at"]),
        )
    logger.info("key_created", extra={"key_name": name, "key_role": role})
    return entry


def list_keys() -> list[dict]:
    with _db() as conn:
        rows = conn.execute(
            "SELECT id, name, role, created_at FROM api_keys WHERE revoked = 0"
        ).fetchall()
    return [dict(row) for row in rows]


def revoke_key(key_id: str) -> bool:
    with _db() as conn:
        cur = conn.execute(
            "UPDATE api_keys SET revoked = 1 WHERE id = ? AND revoked = 0", (key_id,)
        )
        changed = cur.rowcount > 0
    if changed:
        logger.info("key_revoked", extra={"id": key_id})
    return changed


def seed_admin_key(key_value: str) -> None:
    """Idempotent — ensures the admin key exists and is active on every startup."""
    if not key_value:
        return
    with _db() as conn:
        existing = conn.execute(
            "SELECT id, revoked FROM api_keys WHERE key = ?", (key_value,)
        ).fetchone()
        if existing:
            if existing["revoked"]:
                conn.execute("UPDATE api_keys SET revoked = 0 WHERE key = ?", (key_value,))
                logger.info("admin_key_reactivated", extra={"key_name": "Initial Admin"})
            return
        conn.execute(
            "INSERT INTO api_keys (id, name, key, role, created_at, revoked) VALUES (?, ?, ?, 'admin', ?, 0)",
            (str(uuid.uuid4()), "Initial Admin", key_value, datetime.now(timezone.utc).isoformat()),
        )
    logger.info("admin_key_seeded", extra={"key_name": "Initial Admin"})


# ── Model visibility ─────────────────────────────────────────────────────────────

def get_disabled_models() -> set:
    with _db() as conn:
        rows = conn.execute("SELECT name FROM model_config WHERE enabled = 0").fetchall()
    return {row["name"] for row in rows}


def set_model_enabled(name: str, enabled: bool) -> None:
    with _db() as conn:
        conn.execute(
            "INSERT INTO model_config (name, enabled) VALUES (?, ?) "
            "ON CONFLICT(name) DO UPDATE SET enabled = excluded.enabled",
            (name, int(enabled)),
        )
    logger.info("model_visibility_changed", extra={"model": name, "enabled": enabled})
