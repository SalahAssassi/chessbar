from django.conf import settings
from django.db import models


class DeviceToken(models.Model):
    """Jeton FCM d'un appareil (navigateur ou mobile) pour les notifications push."""

    class Platform(models.TextChoices):
        WEB = "web", "Web"
        ANDROID = "android", "Android"
        IOS = "ios", "iOS"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="device_tokens"
    )
    token = models.CharField(max_length=512, unique=True)
    platform = models.CharField(max_length=10, choices=Platform.choices, default=Platform.WEB)
    created_at = models.DateTimeField(auto_now_add=True)
    last_seen_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "appareil (push)"
        verbose_name_plural = "appareils (push)"

    def __str__(self):
        return f"{self.user} — {self.get_platform_display()}"


class Notification(models.Model):
    """Notification reçue par un utilisateur : sert de boîte de réception et de journal.

    `dedupe_key` garantit qu'un même message (ex. rappel d'un tournoi) n'est envoyé qu'une fois.
    """

    class Kind(models.TextChoices):
        REGISTRATION = "registration", "Inscription confirmée"
        REMINDER = "reminder", "Rappel de tournoi"
        SUBSCRIPTION_ENDED = "subscription_ended", "Abonnement terminé"
        CAMPAIGN = "campaign", "Actualité / promotion"
        QUALIFICATION = "qualification", "Qualification en phase finale"
        TOURNAMENT_CANCELLED = "tournament_cancelled", "Tournoi annulé"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="notifications"
    )
    kind = models.CharField(max_length=20, choices=Kind.choices)
    title = models.CharField(max_length=150)
    body = models.TextField()
    url = models.CharField(max_length=255, blank=True)
    dedupe_key = models.CharField(max_length=120, unique=True, null=True, blank=True)
    emailed_at = models.DateTimeField(null=True, blank=True)
    pushed_at = models.DateTimeField(null=True, blank=True)
    read_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-pk"]
        verbose_name = "notification"
        indexes = [models.Index(fields=["user", "read_at"])]

    def __str__(self):
        return f"{self.user} — {self.title}"


class Campaign(models.Model):
    """Actualité ou promotion envoyée par l'admin aux joueurs ayant accepté le marketing."""

    class Status(models.TextChoices):
        DRAFT = "draft", "Brouillon"
        SCHEDULED = "scheduled", "Planifiée"
        SENDING = "sending", "Envoi en cours"
        SENT = "sent", "Envoyée"

    title = models.CharField("titre", max_length=150)
    body = models.TextField("message")
    url = models.CharField("lien (chemin du site)", max_length=255, blank=True)
    send_email = models.BooleanField("par email", default=True)
    send_push = models.BooleanField("en push", default=True)
    city = models.CharField(
        "ville ciblée", max_length=100, blank=True, help_text="Vide = toutes les villes"
    )
    scheduled_at = models.DateTimeField(
        "envoi planifié le", null=True, blank=True, help_text="Vide = envoi immédiat"
    )
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.DRAFT)
    recipients_count = models.PositiveIntegerField("destinataires", default=0)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    sent_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "campagne"

    def __str__(self):
        return self.title
