"""Réglages des tests : rapides et sans dépendance externe (Stripe, emails, Redis)."""

import tempfile

from .base import *  # noqa: F403

DEBUG = False
PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
CELERY_TASK_ALWAYS_EAGER = True
CELERY_TASK_EAGER_PROPAGATES = True
WEATHER_ENABLED = False  # aucun appel réseau à Open-Meteo pendant les tests
STRIPE_SECRET_KEY = "sk_test_dummy"
STRIPE_WEBHOOK_SECRET = "whsec_test_dummy"
MEDIA_ROOT = tempfile.mkdtemp(prefix="chessbar-media-")
PRIVATE_MEDIA_ROOT = tempfile.mkdtemp(prefix="chessbar-private-")
CELERY_BROKER_URL = "memory://"
ADMIN_2FA_REQUIRED = False  # activée explicitement dans les tests de la 2FA
