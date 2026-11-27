from django.conf import settings
from django.shortcuts import redirect
from django.urls import reverse
from django.utils.http import urlencode

OTP_SESSION_KEY = "admin_otp_user"
ADMIN_PREFIX = "/admin/"
EXEMPT = ("login/", "logout/", "2fa/", "jsi18n/")


class AdminOTPMiddleware:
    """Impose la double authentification (TOTP) à tout le staff sur l'administration."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if self._needs_otp(request):
            target = reverse("admin-2fa")
            return redirect(f"{target}?{urlencode({'next': request.get_full_path()})}")
        return self.get_response(request)

    @staticmethod
    def _needs_otp(request) -> bool:
        if not getattr(settings, "ADMIN_2FA_REQUIRED", True):
            return False
        path = request.path
        if not path.startswith(ADMIN_PREFIX) or path[len(ADMIN_PREFIX) :].startswith(EXEMPT):
            return False
        user = getattr(request, "user", None)
        if not (user and user.is_authenticated and user.is_staff):
            return False  # la page de connexion de l'admin s'en charge
        return request.session.get(OTP_SESSION_KEY) != user.pk
