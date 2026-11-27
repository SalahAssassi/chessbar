from django.contrib.auth.signals import user_logged_in, user_login_failed
from django.dispatch import receiver

from .audit import audit
from .middleware import ADMIN_PREFIX
from .models import AuditLog


def _is_admin(request) -> bool:
    return request is not None and request.path.startswith(ADMIN_PREFIX)


@receiver(user_logged_in, dispatch_uid="audit_admin_login")
def on_login(sender, request, user, **kwargs):
    if _is_admin(request) and user.is_staff:
        audit(AuditLog.Action.ADMIN_LOGIN, actor=user, request=request)


@receiver(user_login_failed, dispatch_uid="audit_admin_login_failed")
def on_login_failed(sender, credentials, request=None, **kwargs):
    if _is_admin(request):
        attempted = str(credentials.get("username") or credentials.get("email") or "")[:255]
        audit(AuditLog.Action.ADMIN_LOGIN_FAILED, target=attempted, request=request)
