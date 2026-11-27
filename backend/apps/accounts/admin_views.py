"""Pages de l'administration : double authentification et tableau de bord."""

from django import forms
from django.contrib import admin
from django.contrib.admin.views.decorators import staff_member_required
from django.shortcuts import redirect, render
from django.utils import timezone
from django.utils.http import url_has_allowed_host_and_scheme

from . import dashboard, security
from .audit import audit
from .middleware import OTP_SESSION_KEY
from .models import AdminOTPDevice, AuditLog


class OTPForm(forms.Form):
    code = forms.CharField(
        label="Code à 6 chiffres",
        max_length=8,
        widget=forms.TextInput(attrs={"autocomplete": "one-time-code", "inputmode": "numeric"}),
    )


def _safe_next(request) -> str:
    target = request.POST.get("next") or request.GET.get("next") or "/admin/"
    if url_has_allowed_host_and_scheme(target, {request.get_host()}, request.is_secure()):
        return target
    return "/admin/"


@staff_member_required
def otp_view(request):
    user = request.user
    device, _ = AdminOTPDevice.objects.get_or_create(
        user=user, defaults={"secret": security.new_secret()}
    )
    setup = device.confirmed_at is None
    form = OTPForm(request.POST or None)
    error = ""
    if request.method == "POST" and form.is_valid():
        if security.is_locked(user.pk):
            error = "Trop d'essais : réessaie dans 10 minutes."
        else:
            step = security.verify(device.secret, form.cleaned_data["code"], device.last_used_step)
            if step is None:
                security.record_failure(user.pk)
                audit(AuditLog.Action.OTP_FAILED, actor=user, request=request)
                error = "Code incorrect."
            else:
                security.reset_failures(user.pk)
                device.last_used_step = step
                if setup:
                    device.confirmed_at = timezone.now()
                    audit(AuditLog.Action.OTP_ENABLED, actor=user, request=request)
                device.save()
                request.session[OTP_SESSION_KEY] = user.pk
                return redirect(_safe_next(request))
    context = {
        **admin.site.each_context(request),
        "title": "Double authentification",
        "form": form,
        "error": error,
        "setup": setup,
        "secret": device.secret if setup else "",
        "uri": security.provisioning_uri(device.secret, user.email) if setup else "",
        "next": _safe_next(request),
    }
    return render(request, "admin/accounts/otp.html", context)


@staff_member_required
def dashboard_view(request):
    context = {
        **admin.site.each_context(request),
        "title": "Tableau de bord",
        "stats": dashboard.platform_stats(),
    }
    return render(request, "admin/accounts/dashboard.html", context)
