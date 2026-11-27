from django.contrib import admin, messages
from django.db import transaction

from . import services
from .models import Campaign, DeviceToken, Notification


@admin.register(Campaign)
class CampaignAdmin(admin.ModelAdmin):
    """Actualités / promotions : envoyées aux seuls joueurs ayant accepté le marketing."""

    list_display = ("title", "status", "city", "scheduled_at", "recipients_count", "sent_at")
    list_filter = ("status",)
    fields = ("title", "body", "url", "send_email", "send_push", "city", "scheduled_at")
    actions = ["send_now", "schedule"]

    def save_model(self, request, obj, form, change):
        if not change:
            obj.created_by = request.user
        super().save_model(request, obj, form, change)

    def get_readonly_fields(self, request, obj=None):
        if obj and obj.status != Campaign.Status.DRAFT:
            return self.fields
        return ()

    @admin.action(description="Envoyer maintenant")
    def send_now(self, request, queryset):
        from .tasks import send_campaign

        pending = queryset.filter(status__in=[Campaign.Status.DRAFT, Campaign.Status.SCHEDULED])
        pks = list(pending.values_list("pk", flat=True))
        for pk in pks:
            transaction.on_commit(lambda pk=pk: send_campaign.delay(pk))
        messages.success(request, f"{len(pks)} campagne(s) en cours d'envoi.")

    @admin.action(description="Planifier (envoi à la date prévue)")
    def schedule(self, request, queryset):
        count = queryset.filter(status=Campaign.Status.DRAFT).update(
            status=Campaign.Status.SCHEDULED
        )
        messages.success(request, f"{count} campagne(s) planifiée(s).")

    def changeform_view(self, request, object_id=None, form_url="", extra_context=None):
        extra_context = extra_context or {}
        campaign = Campaign.objects.filter(pk=object_id).first() if object_id else None
        if campaign:
            audience = services.campaign_audience(campaign).count()
            extra_context["subtitle"] = f"{audience} destinataire(s) potentiel(s)"
        return super().changeform_view(request, object_id, form_url, extra_context)


@admin.register(Notification)
class NotificationAdmin(admin.ModelAdmin):
    list_display = ("user", "kind", "title", "created_at", "emailed_at", "pushed_at", "read_at")
    list_filter = ("kind",)
    search_fields = ("user__email", "title")
    readonly_fields = [f.name for f in Notification._meta.fields]

    def has_add_permission(self, request):
        return False


@admin.register(DeviceToken)
class DeviceTokenAdmin(admin.ModelAdmin):
    list_display = ("user", "platform", "created_at", "last_seen_at")
    list_filter = ("platform",)
    search_fields = ("user__email",)
    readonly_fields = ("user", "token", "platform", "created_at", "last_seen_at")

    def has_add_permission(self, request):
        return False
