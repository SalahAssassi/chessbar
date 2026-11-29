from django.conf import settings
from django.db import models
from django.utils import timezone
from django.utils.text import slugify

from apps.venues.models import Venue

# En dessous de ce seuil, le format « auto » joue en Round Robin, sinon en système suisse
ROUND_ROBIN_MAX_PLAYERS = 8


def upcoming_q(prefix: str = "") -> models.Q:
    """Tournoi « à venir » : publié et pas encore commencé, ou en cours.

    `prefix` permet de filtrer depuis un autre modèle (ex. "tournaments__").
    """
    status = Tournament.Status
    return models.Q(
        **{f"{prefix}status": status.PUBLISHED, f"{prefix}starts_at__gte": timezone.now()}
    ) | models.Q(**{f"{prefix}status": status.ONGOING})


class Tournament(models.Model):
    """Un tournoi organisé dans un bar partenaire. Chaque tournoi a son propre lieu."""

    class Format(models.TextChoices):
        AUTO = "auto", "Automatique (selon le nombre de joueurs)"
        ROUND_ROBIN = "round_robin", "Toutes rondes (Round Robin)"
        SWISS = "swiss", "Système suisse"

    class Status(models.TextChoices):
        DRAFT = "draft", "Brouillon"
        PUBLISHED = "published", "Inscriptions ouvertes"
        ONGOING = "ongoing", "En cours"
        FINISHED = "finished", "Terminé"
        CANCELLED = "cancelled", "Annulé"

    venue = models.ForeignKey(
        Venue, on_delete=models.PROTECT, related_name="tournaments", verbose_name="bar"
    )
    organizer = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="organized_tournaments"
    )
    title = models.CharField("titre", max_length=150)
    slug = models.SlugField(max_length=180, unique=True, blank=True)
    description = models.TextField(blank=True)
    cover = models.ImageField(upload_to="tournaments/", blank=True)

    starts_at = models.DateTimeField("début")
    registration_deadline = models.DateTimeField("fin des inscriptions", null=True, blank=True)
    max_players = models.PositiveIntegerField("places", default=16)
    ticket_price_cents = models.PositiveIntegerField(
        "prix du ticket (centimes)", default=500, help_text="500 = 5,00 €"
    )
    time_control = models.CharField(
        "cadence", max_length=20, default="5+3", help_text="minutes + incrément, ex. 5+3"
    )
    format = models.CharField(max_length=20, choices=Format.choices, default=Format.AUTO)
    swiss_rounds = models.PositiveSmallIntegerField("rondes (suisse)", default=5)

    status = models.CharField(max_length=12, choices=Status.choices, default=Status.DRAFT)
    venue_approved = models.BooleanField(
        "validé par le bar",
        default=False,
        help_text="Un tournoi ne peut être publié qu'après l'accord du bar qui l'accueille.",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["starts_at"]
        verbose_name = "tournoi"

    def __str__(self):
        return f"{self.title} — {self.venue.name} ({self.starts_at:%d/%m/%Y})"

    def save(self, *args, **kwargs):
        if not self.slug:
            base = slugify(f"{self.title}-{self.starts_at:%Y-%m-%d}")
            slug, i = base, 1
            while Tournament.objects.filter(slug=slug).exclude(pk=self.pk).exists():
                i += 1
                slug = f"{base}-{i}"
            self.slug = slug
        super().save(*args, **kwargs)

    # --- Inscriptions -------------------------------------------------------
    @property
    def confirmed_count(self) -> int:
        return self.registrations.filter(status=Registration.Status.CONFIRMED).count()

    @property
    def spots_left(self) -> int:
        taken = self.registrations.exclude(status=Registration.Status.CANCELLED).count()
        return max(self.max_players - taken, 0)

    @property
    def registration_open(self) -> bool:
        if self.status != self.Status.PUBLISHED:
            return False
        deadline = self.registration_deadline or self.starts_at
        return timezone.now() < deadline and self.spots_left > 0

    # --- Format -------------------------------------------------------------
    def resolved_format(self) -> str:
        """Le format réellement joué : « auto » est tranché au lancement."""
        if self.format != self.Format.AUTO:
            return self.format
        if self.confirmed_count <= ROUND_ROBIN_MAX_PLAYERS:
            return self.Format.ROUND_ROBIN
        return self.Format.SWISS


class Registration(models.Model):
    class Status(models.TextChoices):
        PENDING_PAYMENT = "pending_payment", "En attente de paiement"
        CONFIRMED = "confirmed", "Confirmée"
        CANCELLED = "cancelled", "Annulée"

    class PaymentMethod(models.TextChoices):
        FREE = "free", "Gratuit"
        CARD = "card", "Carte (Stripe)"
        TICKET = "ticket", "Ticket du solde"
        SUBSCRIPTION = "subscription", "Abonnement"

    tournament = models.ForeignKey(
        Tournament, on_delete=models.CASCADE, related_name="registrations"
    )
    player = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="registrations"
    )
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING_PAYMENT)
    payment_method = models.CharField(
        "moyen de paiement",
        max_length=12,
        choices=PaymentMethod.choices,
        default=PaymentMethod.FREE,
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "inscription"
        constraints = [
            models.UniqueConstraint(fields=["tournament", "player"], name="unique_registration"),
        ]

    def __str__(self):
        return f"{self.player} → {self.tournament.title} ({self.get_status_display()})"


class Round(models.Model):
    tournament = models.ForeignKey(Tournament, on_delete=models.CASCADE, related_name="rounds")
    number = models.PositiveSmallIntegerField("ronde")

    class Meta:
        ordering = ["number"]
        verbose_name = "ronde"
        constraints = [
            models.UniqueConstraint(fields=["tournament", "number"], name="unique_round"),
        ]

    def __str__(self):
        return f"{self.tournament.title} — ronde {self.number}"

    @property
    def is_complete(self) -> bool:
        return not self.games.filter(result=Game.Result.PENDING).exists()


class Game(models.Model):
    class Result(models.TextChoices):
        PENDING = "", "À jouer"
        WHITE_WINS = "1-0", "1-0"
        BLACK_WINS = "0-1", "0-1"
        DRAW = "1/2-1/2", "½-½"
        BYE = "bye", "Exempt"

    round = models.ForeignKey(Round, on_delete=models.CASCADE, related_name="games")
    board = models.PositiveSmallIntegerField("table")
    white = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="games_as_white"
    )
    black = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="games_as_black",
        null=True,
        blank=True,
    )
    result = models.CharField(
        max_length=8, choices=Result.choices, default=Result.PENDING, blank=True
    )

    class Meta:
        ordering = ["round__number", "board"]
        verbose_name = "partie"

    def __str__(self):
        black = self.black or "exempt"
        return f"R{self.round.number} T{self.board} : {self.white} – {black} {self.result}"

    def points(self) -> tuple[float, float]:
        """(points des blancs, points des noirs)."""
        return {
            self.Result.WHITE_WINS: (1.0, 0.0),
            self.Result.BLACK_WINS: (0.0, 1.0),
            self.Result.DRAW: (0.5, 0.5),
            self.Result.BYE: (1.0, 0.0),
        }.get(self.result, (0.0, 0.0))
