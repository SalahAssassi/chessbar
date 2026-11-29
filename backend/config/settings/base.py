"""Réglages communs à tous les environnements (dev, prod)."""

from datetime import timedelta
from pathlib import Path

import environ
from celery.schedules import crontab

BASE_DIR = Path(__file__).resolve().parent.parent.parent
env = environ.Env()
environ.Env.read_env(BASE_DIR.parent / ".env")

SECRET_KEY = env("DJANGO_SECRET_KEY")
DEBUG = env.bool("DJANGO_DEBUG", default=False)
ALLOWED_HOSTS = env.list("DJANGO_ALLOWED_HOSTS", default=["localhost", "127.0.0.1"])

DJANGO_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
]
THIRD_PARTY_APPS = [
    "rest_framework",
    "rest_framework_simplejwt",
    "corsheaders",
    "django_filters",
    "drf_spectacular",
]
LOCAL_APPS = [
    "apps.accounts",
    "apps.venues",
    "apps.tournaments",
    "apps.ticketing",
    "apps.academy",
    "apps.payments",
    "apps.ratings",
    "apps.loyalty",
    "apps.notifications",
    "apps.championships",
]
INSTALLED_APPS = DJANGO_APPS + THIRD_PARTY_APPS + LOCAL_APPS

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "apps.accounts.middleware.AdminOTPMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

DATABASES = {"default": env.db("DATABASE_URL")}

# Double authentification obligatoire pour le staff sur /admin/
ADMIN_2FA_REQUIRED = env.bool("ADMIN_2FA_REQUIRED", default=True)

# Utilisateur personnalisé : à définir AVANT la première migration.
AUTH_USER_MODEL = "accounts.User"

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "fr-fr"
TIME_ZONE = "Europe/Paris"
USE_I18N = True
USE_TZ = True

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
MEDIA_URL = "media/"
MEDIA_ROOT = BASE_DIR / "media"
# Fichiers privés (PDF de cours) : jamais servis directement, uniquement par URL signée
PRIVATE_MEDIA_ROOT = env.path("PRIVATE_MEDIA_ROOT", default=BASE_DIR / "private_media")
PRIVATE_DOWNLOAD_MAX_AGE = 10 * 60  # secondes de validité d'un lien de téléchargement

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# --- API -------------------------------------------------------------------
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "rest_framework_simplejwt.authentication.JWTAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticatedOrReadOnly"],
    "DEFAULT_FILTER_BACKENDS": ["django_filters.rest_framework.DjangoFilterBackend"],
    "DEFAULT_PAGINATION_CLASS": "config.pagination.StandardPagination",
    "PAGE_SIZE": 20,
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "EXCEPTION_HANDLER": "config.exceptions.api_exception_handler",
    # Nombre de proxys de confiance devant l'API (nginx, serveur Next) : la limitation
    # de débit utilise alors l'IP du visiteur transmise dans X-Forwarded-For.
    "NUM_PROXIES": env.int("DRF_NUM_PROXIES", default=None),
    "DEFAULT_THROTTLE_CLASSES": [
        "rest_framework.throttling.AnonRateThrottle",
        "rest_framework.throttling.UserRateThrottle",
        "rest_framework.throttling.ScopedRateThrottle",
    ],
    "DEFAULT_THROTTLE_RATES": {
        "anon": env("THROTTLE_ANON", default="120/min"),
        "user": env("THROTTLE_USER", default="600/min"),
        "auth": env("THROTTLE_AUTH", default="10/min"),
    },
}
SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=30),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=7),
    "ROTATE_REFRESH_TOKENS": True,
}
SPECTACULAR_SETTINGS = {
    "TITLE": "ChessBar API",
    "VERSION": "0.1.0",
    # Plusieurs modèles ont un champ « status » : un nom explicite par énumération
    "ENUM_NAME_OVERRIDES": {
        "TournamentStatusEnum": "apps.tournaments.models.Tournament.Status",
        "RegistrationStatusEnum": "apps.tournaments.models.Registration.Status",
        "VenueStatusEnum": "apps.venues.models.Venue.Status",
        "VenueInvoiceStatusEnum": "apps.venues.models.VenueInvoice.Status",
        "PaymentStatusEnum": "apps.payments.models.Payment.Status",
        "CourseStatusEnum": "apps.academy.models.Course.Status",
        "OrganizerApplicationStatusEnum": "apps.accounts.models.OrganizerApplication.Status",
        "SeasonFinalKindEnum": "apps.championships.models.SeasonFinal.Kind",
        "QualificationReasonEnum": "apps.championships.models.Qualification.Reason",
    },
}

CORS_ALLOWED_ORIGINS = env.list("CORS_ALLOWED_ORIGINS", default=["http://localhost:3000"])

# --- Tâches de fond (Celery + Redis) -----------------------------------------
CELERY_BROKER_URL = env("REDIS_URL", default="redis://localhost:6379/0")
CELERY_RESULT_BACKEND = CELERY_BROKER_URL
CELERY_TIMEZONE = TIME_ZONE
CELERY_BEAT_SCHEDULE = {
    "venue-monthly-invoices": {
        "task": "apps.venues.tasks.generate_monthly_invoices",
        "schedule": crontab(minute=0, hour=3, day_of_month=1),
    },
    "tournament-reminders": {
        "task": "apps.notifications.tasks.send_reminders",
        "schedule": crontab(minute=0),  # toutes les heures
    },
    "scheduled-campaigns": {
        "task": "apps.notifications.tasks.send_due_campaigns",
        "schedule": 5 * 60,
    },
    "expire-gift-subscriptions": {
        "task": "apps.ticketing.tasks.expire_gift_subscriptions",
        "schedule": 60 * 60,  # toutes les heures
    },
    "tournament-weather-backfill": {
        "task": "apps.ratings.tasks.backfill_weather",
        "schedule": crontab(minute=30, hour=4),  # tous les jours à 4 h 30
    },
}

# URL du front (redirections Stripe, liens dans les emails)
FRONTEND_URL = env("FRONTEND_URL", default="http://localhost:3000")

# --- Emails et push ---------------------------------------------------------------
EMAIL_BACKEND = env("EMAIL_BACKEND", default="django.core.mail.backends.smtp.EmailBackend")
EMAIL_HOST = env("EMAIL_HOST", default="localhost")
EMAIL_PORT = env.int("EMAIL_PORT", default=587)
EMAIL_HOST_USER = env("EMAIL_HOST_USER", default="")
EMAIL_HOST_PASSWORD = env("EMAIL_HOST_PASSWORD", default="")
EMAIL_USE_TLS = env.bool("EMAIL_USE_TLS", default=True)
DEFAULT_FROM_EMAIL = env("DEFAULT_FROM_EMAIL", default="ChessBar <no-reply@chessbar.fr>")
FCM_PROJECT_ID = env("FCM_PROJECT_ID", default="")
# Météo des tournois (Open-Meteo) : clé obligatoire pour un usage commercial
OPEN_METEO_API_KEY = env("OPEN_METEO_API_KEY", default="")
WEATHER_ENABLED = env.bool("WEATHER_ENABLED", default=True)
FCM_SERVICE_ACCOUNT_JSON = env("FCM_SERVICE_ACCOUNT_JSON", default="")  # JSON ou base64

# --- Vidéos (Cloudflare Stream, lecture par jeton signé) ---------------------------
CLOUDFLARE_ACCOUNT_ID = env("CLOUDFLARE_ACCOUNT_ID", default="")
CLOUDFLARE_STREAM_API_TOKEN = env("CLOUDFLARE_STREAM_API_TOKEN", default="")
CLOUDFLARE_STREAM_CUSTOMER_CODE = env("CLOUDFLARE_STREAM_CUSTOMER_CODE", default="")
CLOUDFLARE_STREAM_KEY_ID = env("CLOUDFLARE_STREAM_KEY_ID", default="")
CLOUDFLARE_STREAM_SIGNING_KEY = env("CLOUDFLARE_STREAM_SIGNING_KEY", default="")  # PEM en base64
VIDEO_TOKEN_MAX_AGE = 2 * 60 * 60  # secondes

# --- Stripe -----------------------------------------------------------------
STRIPE_SECRET_KEY = env("STRIPE_SECRET_KEY", default="")
STRIPE_PUBLISHABLE_KEY = env("STRIPE_PUBLISHABLE_KEY", default="")
STRIPE_WEBHOOK_SECRET = env("STRIPE_WEBHOOK_SECRET", default="")
