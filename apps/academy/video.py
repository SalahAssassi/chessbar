"""Vidéos des cours via Cloudflare Stream.

- Les vidéos sont créées avec `requireSignedURLs` : impossible de les lire sans jeton.
- Le jeton de lecture (JWT RS256) est signé localement avec la clé Stream : aucun appel
  réseau à chaque lecture, et il expire (VIDEO_TOKEN_MAX_AGE).
- Le formateur envoie sa vidéo directement à Cloudflare (« direct creator upload »).
"""

import base64
import json
import time
import urllib.error
import urllib.request
from dataclasses import dataclass

import jwt
from django.conf import settings

API = "https://api.cloudflare.com/client/v4/accounts/{account}/stream/direct_upload"
MAX_VIDEO_SECONDS = 3 * 60 * 60


class VideoUnavailable(Exception):
    """Cloudflare Stream n'est pas configuré ou ne répond pas."""


@dataclass(frozen=True)
class DirectUpload:
    upload_url: str
    video_uid: str


def _signing_key() -> str:
    raw = settings.CLOUDFLARE_STREAM_SIGNING_KEY
    if not raw or not settings.CLOUDFLARE_STREAM_KEY_ID:
        raise VideoUnavailable("Lecture vidéo non configurée.")
    return base64.b64decode(raw).decode() if "BEGIN" not in raw else raw


def playback_token(video_uid: str) -> str:
    key_id = settings.CLOUDFLARE_STREAM_KEY_ID
    claims = {
        "sub": video_uid,
        "kid": key_id,
        "exp": int(time.time()) + settings.VIDEO_TOKEN_MAX_AGE,
        "accessRules": [{"type": "any", "action": "allow"}],
    }
    return jwt.encode(claims, _signing_key(), algorithm="RS256", headers={"kid": key_id})


def iframe_url(video_uid: str) -> str:
    code = settings.CLOUDFLARE_STREAM_CUSTOMER_CODE
    if not code:
        raise VideoUnavailable("Lecture vidéo non configurée.")
    return f"https://customer-{code}.cloudflarestream.com/{playback_token(video_uid)}/iframe"


def create_direct_upload(*, lesson_id: int) -> DirectUpload:
    account, token = settings.CLOUDFLARE_ACCOUNT_ID, settings.CLOUDFLARE_STREAM_API_TOKEN
    if not account or not token:
        raise VideoUnavailable("Envoi de vidéos non configuré.")
    body = json.dumps(
        {
            "maxDurationSeconds": MAX_VIDEO_SECONDS,
            "requireSignedURLs": True,
            "meta": {"lesson_id": str(lesson_id)},
        }
    ).encode()
    request = urllib.request.Request(
        API.format(account=account),
        data=body,
        method="POST",
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            payload = json.load(response)
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        raise VideoUnavailable("Cloudflare Stream ne répond pas.") from exc
    result = payload.get("result") or {}
    if not payload.get("success") or not result.get("uploadURL") or not result.get("uid"):
        raise VideoUnavailable("Cloudflare Stream a refusé l'envoi.")
    return DirectUpload(upload_url=result["uploadURL"], video_uid=result["uid"])
