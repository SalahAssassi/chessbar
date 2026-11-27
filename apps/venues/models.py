from django.conf import settings
from django.db import models
from django.utils.text import slugify


class Venue(models.Model):
    """Fiche d'un bar / café partenaire qui accueille des tournois."""

    class Status(models.TextChoices):
        PENDING = "pending", "En attente de validation"
        ACTIVE = "active", "Actif"
        SUSPENDED = "suspended", "Suspendu"

    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="venues"
    )
    name = models.CharField("nom", max_length=150)
    slug = models.SlugField(max_length=170, unique=True, blank=True)
    description = models.TextField(blank=True)
    cover = models.ImageField(upload_to="venues/", blank=True)

    address = models.CharField("adresse", max_length=255)
    city = models.CharField("ville", max_length=100, db_index=True)
    postal_code = models.CharField(max_length=12)
    latitude = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    longitude = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    google_place_id = models.CharField(max_length=128, blank=True)

    capacity = models.PositiveIntegerField("places", default=20)
    website = models.URLField(blank=True)
    siret = models.CharField(max_length=14, blank=True)

    # Estimation du CA indirect = conso moyenne × nb joueurs (cahier des charges)
    avg_spend_per_player_cents = models.PositiveIntegerField(
        "consommation moyenne par joueur (centimes)", default=0
    )

    status = models.CharField(max_length=12, choices=Status.choices, default=Status.PENDING)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["name"]
        verbose_name = "bar partenaire"
        verbose_name_plural = "bars partenaires"

    def __str__(self):
        return f"{self.name} ({self.city})"

    def save(self, *args, **kwargs):
        if not self.slug:
            base = slugify(f"{self.name}-{self.city}")
            slug, i = base, 1
            while Venue.objects.filter(slug=slug).exclude(pk=self.pk).exists():
                i += 1
                slug = f"{base}-{i}"
            self.slug = slug
        super().save(*args, **kwargs)


class VenuePhoto(models.Model):
    venue = models.ForeignKey(Venue, on_delete=models.CASCADE, related_name="photos")
    image = models.ImageField(upload_to="venues/photos/")
    position = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["position"]
        verbose_name = "photo du bar"
        verbose_name_plural = "photos du bar"

    def __str__(self):
        return f"Photo {self.position} — {self.venue}"


class BillingSettings(models.Model):
    """Tarif facturé aux bars par joueur (une seule ligne, modifiable dans l'admin)."""

    price_per_player_cents = models.PositiveIntegerField(
        "prix par joueur (centimes)", default=100, help_text="100 = 1 € ; 200 = 2 €"
    )

    class Meta:
        verbose_name = "réglages de facturation"
        verbose_name_plural = "réglages de facturation"

    def __str__(self):
        return f"Facturation bars : {self.price_per_player_cents / 100:.2f} € par joueur"

    @classmethod
    def current(cls) -> "BillingSettings":
        return cls.objects.get_or_create(pk=1)[0]


class VenueInvoice(models.Model):
    """Facture mensuelle d'un bar : nombre de joueurs × tarif unitaire."""

    class Status(models.TextChoices):
        ISSUED = "issued", "Émise"
        PAID = "paid", "Payée"
        CANCELLED = "cancelled", "Annulée"

    venue = models.ForeignKey(Venue, on_delete=models.PROTECT, related_name="invoices")
    number = models.CharField("numéro", max_length=30, unique=True)
    month = models.DateField("mois facturé", help_text="1er jour du mois")
    players_count = models.PositiveIntegerField("joueurs")
    tournaments_count = models.PositiveIntegerField("tournois")
    unit_price_cents = models.PositiveIntegerField("prix par joueur (centimes)")
    amount_cents = models.PositiveIntegerField("montant (centimes)")
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.ISSUED)
    issued_at = models.DateTimeField(auto_now_add=True)
    paid_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-month", "venue__name"]
        verbose_name = "facture bar"
        verbose_name_plural = "factures bars"
        constraints = [
            models.UniqueConstraint(fields=["venue", "month"], name="unique_invoice_per_month"),
            models.CheckConstraint(
                condition=models.Q(
                    amount_cents=models.F("players_count") * models.F("unit_price_cents")
                ),
                name="invoice_amount_matches",
            ),
        ]

    def __str__(self):
        return f"{self.number} — {self.venue.name} ({self.month:%m/%Y})"
