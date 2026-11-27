"""Sécurité de l'administration : TOTP (RFC 6238) et journal d'audit."""

import base64
import hashlib
import hmac
import secrets
import struct
import time
from urllib.parse import quote

from django.core.cache import cache

TOTP_STEP = 30
TOTP_DIGITS = 6
MAX_ATTEMPTS = 5
LOCK_SECONDS = 10 * 60


def new_secret() -> str:
    return base64.b32encode(secrets.token_bytes(20)).decode().rstrip("=")


def _code(secret: str, counter: int) -> str:
    key = base64.b32decode(secret + "=" * (-len(secret) % 8))
    digest = hmac.new(key, struct.pack(">Q", counter), hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    value = struct.unpack(">I", digest[offset : offset + 4])[0] & 0x7FFFFFFF
    return str(value % 10**TOTP_DIGITS).zfill(TOTP_DIGITS)


def current_code(secret: str, at: float | None = None) -> str:
    return _code(secret, int((at or time.time()) // TOTP_STEP))


def verify(secret: str, code: str, last_step: int | None) -> int | None:
    """Renvoie le pas de temps validé, ou None. Tolère ±30 s ; un code ne sert qu'une fois."""
    code = code.strip().replace(" ", "")
    if not (code.isdigit() and len(code) == TOTP_DIGITS):
        return None
    now = int(time.time() // TOTP_STEP)
    for step in (now - 1, now, now + 1):
        if last_step is not None and step <= last_step:
            continue  # rejeu d'un code déjà utilisé
        if hmac.compare_digest(_code(secret, step), code):
            return step
    return None


def provisioning_uri(secret: str, email: str) -> str:
    label = quote(f"ChessBar:{email}")
    return f"otpauth://totp/{label}?secret={secret}&issuer=ChessBar&digits=6&period=30"


# --- Limitation des essais ----------------------------------------------------------
def _key(user_id: int) -> str:
    return f"otp-attempts:{user_id}"


def is_locked(user_id: int) -> bool:
    return cache.get(_key(user_id), 0) >= MAX_ATTEMPTS


def record_failure(user_id: int) -> None:
    key = _key(user_id)
    cache.add(key, 0, LOCK_SECONDS)
    cache.incr(key)


def reset_failures(user_id: int) -> None:
    cache.delete(_key(user_id))
