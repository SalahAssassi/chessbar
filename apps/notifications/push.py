"""Notifications push via Firebase Cloud Messaging (API HTTP v1).

Le jeton OAuth est obtenu avec le compte de service (JWT RS256 signé localement),
puis mis en cache jusqu'à son expiration. Sans configuration, le push est simplement ignoré.
"""

import base64
import json
import logging
import time
import urllib.error
import urllib.parse
import urllib.request

import jwt
from django.conf import settings
from django.core.cache import cache

logger = logging.getLogger(__name__)
TOKEN_URL = "https://oauth2.googleapis.com/token"
SEND_URL = "https://fcm.googleapis.com/v1/projects/{project}/messages:send"
SCOPE = "https://www.googleapis.com/auth/firebase.messaging"
CACHE_KEY = "fcm-access-token"


class PushUnavailable(Exception):
    """FCM non configuré ou injoignable."""


class InvalidDeviceToken(Exception):
    """Le jeton de l'appareil n'existe plus (application désinstallée, permission retirée)."""


def is_configured() -> bool:
    return bool(settings.FCM_PROJECT_ID and settings.FCM_SERVICE_ACCOUNT_JSON)


def _service_account() -> dict:
    raw = settings.FCM_SERVICE_ACCOUNT_JSON
    return json.loads(raw if raw.lstrip().startswith("{") else base64.b64decode(raw))


def _post(url: str, data: bytes, headers: dict) -> dict:
    request = urllib.request.Request(url, data=data, method="POST", headers=headers)
    with urllib.request.urlopen(request, timeout=10) as response:
        return json.load(response)


def _access_token() -> str:
    token = cache.get(CACHE_KEY)
    if token:
        return token
    account = _service_account()
    now = int(time.time())
    assertion = jwt.encode(
        {
            "iss": account["client_email"],
            "scope": SCOPE,
            "aud": TOKEN_URL,
            "iat": now,
            "exp": now + 3600,
        },
        account["private_key"],
        algorithm="RS256",
    )
    body = urllib.parse.urlencode(
        {"grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer", "assertion": assertion}
    ).encode()
    try:
        payload = _post(TOKEN_URL, body, {"Content-Type": "application/x-www-form-urlencoded"})
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        raise PushUnavailable("Authentification FCM impossible.") from exc
    token = payload["access_token"]
    cache.set(CACHE_KEY, token, timeout=int(payload.get("expires_in", 3600)) - 60)
    return token


def send(device_token: str, *, title: str, body: str, url: str = "") -> None:
    if not is_configured():
        raise PushUnavailable("Push non configuré.")
    message = {
        "message": {
            "token": device_token,
            "notification": {"title": title, "body": body},
            "data": {"url": url},
            "webpush": {"fcm_options": {"link": url}} if url.startswith("https://") else {},
        }
    }
    headers = {
        "Authorization": f"Bearer {_access_token()}",
        "Content-Type": "application/json",
    }
    try:
        _post(
            SEND_URL.format(project=settings.FCM_PROJECT_ID), json.dumps(message).encode(), headers
        )
    except urllib.error.HTTPError as exc:
        if exc.code in (400, 404):
            raise InvalidDeviceToken(device_token) from exc
        raise PushUnavailable(f"FCM : erreur {exc.code}") from exc
    except (urllib.error.URLError, TimeoutError) as exc:
        raise PushUnavailable("FCM injoignable.") from exc
