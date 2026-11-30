import uuid

from django.contrib.auth.models import AbstractUser, UserManager
from django.db import models
from django.db.models.functions import Lower


def normalize_email_address(email: str | None) -> str:
    """Email stocké et comparé sans espaces et en minuscules (« Simo@Test.MA  » → « simo@test.ma »).

    Le clavier des téléphones met souvent une majuscule automatique : sans cela, un compte créé
    sur mobile ne pouvait plus se connecter sur le site.
    """
    return (email or "").strip().lower()


class CustomUserManager(UserManager):
    """Connexion par email (insensible à la casse) plutôt que par nom d'utilisateur."""

    @classmethod
    def normalize_email(cls, email):
        return normalize_email_address(email)

    def get_by_natural_key(self, username):
        # Utilisé par l'authentification (JWT, admin) : la casse saisie n'a pas d'importance
        return self.get(email__iexact=normalize_email_address(username))

    def create_user(self, email, password=None, **extra):
        if not email:
            raise ValueError("L'email est obligatoire")
        email = self.normalize_email(email)
        extra.setdefault("username", email)
        user = self.model(email=email, **extra)
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_superuser(self, email, password=None, **extra):
        extra.setdefault("is_staff", True)
        extra.setdefault("is_superuser", True)
        extra.setdefault("role", User.Role.ADMIN)
        return self.create_user(email, password, **extra)


class User(AbstractUser):
    class Role(models.TextChoices):
        PLAYER = "player", "Joueur"
        ORGANIZER = "organizer", "Organisateur"
        VENUE_OWNER = "venue_owner", "Bar partenaire"
        COACH = "coach", "Formateur"
        ADMIN = "admin", "Administrateur"

    public_id = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)  # QR code
    email = models.EmailField("email", unique=True)
    role = models.CharField(max_length=20, choices=Role.choices, default=Role.PLAYER)
    city = models.CharField("ville", max_length=100, blank=True)
    phone = models.CharField("téléphone", max_length=30, blank=True)
    avatar = models.ImageField(upload_to="avatars/", blank=True)

    # Stripe
    stripe_customer_id = models.CharField(max_length=64, blank=True)  # quand il paie
    stripe_account_id = models.CharField(max_length=64, blank=True)  # quand il reçoit (Connect)
    stripe_payouts_enabled = models.BooleanField(
        "reversements Stripe actifs", default=False, help_text="Mis à jour par Stripe (webhook)."
    )

    # RGPD
    accepted_terms_at = models.DateTimeField(null=True, blank=True)
    marketing_opt_in = models.BooleanField(default=False)
    deleted_at = models.DateTimeField("compte supprimé le", null=True, blank=True)

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = ["username"]

    objects = CustomUserManager()

    class Meta:
        verbose_name = "utilisateur"
        constraints = [
            # Filet de sécurité en base : « Simo@test.ma » et « simo@test.ma » sont le même compte
            models.UniqueConstraint(
                Lower("email"),
                name="accounts_user_email_ci_unique",
                violation_error_message="Un compte existe déjà avec cet email.",
            )
        ]

    def __str__(self):
        return f"{self.get_full_name() or self.email} ({self.get_role_display()})"

    def save(self, *args, **kwargs):
        # Toutes les écritures (inscription, profil, admin) passent par ici
        if self.email:
            normalized = normalize_email_address(self.email)
            if self.username and self.username.strip().lower() == normalized:
                self.username = normalized  # le nom d'utilisateur technique suit l'email
            self.email = normalized
        super().save(*args, **kwargs)

    @property
    def public_name(self) -> str:
        """Nom affiché publiquement (classements, profils) : « Prénom N. », jamais l'email."""
        if self.deleted_at:
            return "Joueur supprimé"
        first, last = self.first_name.strip(), self.last_name.strip()
        if first:
            return f"{first} {last[0]}." if last else first
        return f"Joueur #{self.pk}"

    @property
    def can_receive_payouts(self) -> bool:
        return bool(self.stripe_account_id) and self.stripe_payouts_enabled


class AdminOTPDevice(models.Model):
    """Application d'authentification (TOTP) d'un membre du staff : 2FA de l'admin."""

    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name="otp_device")
    secret = models.CharField(max_length=64)
    confirmed_at = models.DateTimeField(null=True, blank=True)
    last_used_step = models.BigIntegerField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "double authentification (admin)"
        verbose_name_plural = "doubles authentifications (admin)"

    def __str__(self):
        return f"2FA — {self.user.email}"


class AuditLog(models.Model):
    """Journal des actions sensibles (non modifiable)."""

    class Action(models.TextChoices):
        ADMIN_LOGIN = "admin_login", "Connexion à l'admin"
        ADMIN_LOGIN_FAILED = "admin_login_failed", "Échec de connexion à l'admin"
        OTP_FAILED = "otp_failed", "Code 2FA refusé"
        OTP_ENABLED = "otp_enabled", "2FA activée"
        REFUND = "refund", "Remboursement"
        GDPR_EXPORT = "gdpr_export", "Export RGPD"
        ACCOUNT_DELETED = "account_deleted", "Suppression de compte"
        GIFT = "gift", "Cadeau (tickets / abonnement)"
        APPLICATION_REVIEWED = "application_reviewed", "Candidature organisateur traitée"

    actor = models.ForeignKey(
        User, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    actor_label = models.CharField("auteur", max_length=255, blank=True)
    action = models.CharField(max_length=30, choices=Action.choices)
    target = models.CharField("cible", max_length=255, blank=True)
    details = models.JSONField(default=dict, blank=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "journal d'audit"
        verbose_name_plural = "journal d'audit"

    def __str__(self):
        return (
            f"{self.created_at:%d/%m/%Y %H:%M} — {self.get_action_display()} — {self.actor_label}"
        )


class OrganizerApplication(models.Model):
    """Candidature franchise / ambassadeur : si acceptée, le joueur devient organisateur."""

    class Kind(models.TextChoices):
        FRANCHISE = "franchise", "Franchise"
        AMBASSADOR = "ambassador", "Ambassadeur"

    class LegalStatus(models.TextChoices):
        INDIVIDUAL = "individual", "Particulier"
        MICRO = "micro", "Micro-entreprise"
        COMPANY = "company", "Société"
        ASSOCIATION = "association", "Association"

    class Status(models.TextChoices):
        PENDING = "pending", "En attente"
        APPROVED = "approved", "Acceptée"
        REJECTED = "rejected", "Refusée"

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="organizer_applications")
    kind = models.CharField("type", max_length=12, choices=Kind.choices)
    legal_status = models.CharField("statut", max_length=12, choices=LegalStatus.choices)
    company_name = models.CharField("raison sociale", max_length=150, blank=True)
    siret = models.CharField("SIRET / SIREN", max_length=14, blank=True)
    city = models.CharField("ville", max_length=100)
    motivation = models.TextField("motivation", max_length=3000)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)
    reviewed_by = models.ForeignKey(
        User, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "candidature organisateur"
        verbose_name_plural = "candidatures organisateur"
        constraints = [
            models.UniqueConstraint(
                fields=["user"],
                condition=models.Q(status="pending"),
                name="one_pending_application",
            ),
        ]

    def __str__(self):
        return f"{self.user} — {self.get_kind_display()} ({self.get_status_display()})"
