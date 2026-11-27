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
    avg_spend_per_player = models.DecimalField(max_digits=6, decimal_places=2, default=0)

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
