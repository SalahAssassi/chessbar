"""Écriture du journal d'audit."""

from .models import AuditLog


def client_ip(request) -> str | None:
    if request is None:
        return None
    return request.META.get("REMOTE_ADDR")


def audit(action: str, *, actor=None, target="", request=None, **details) -> AuditLog:
    label = getattr(actor, "email", "") if actor is not None else ""
    return AuditLog.objects.create(
        actor=actor if getattr(actor, "pk", None) else None,
        actor_label=label,
        action=action,
        target=str(target)[:255],
        details=details,
        ip_address=client_ip(request),
    )
