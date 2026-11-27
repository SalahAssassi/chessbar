import uuid

from django.conf import settings
from django.core.files.storage import FileSystemStorage
from django.db import models
from django.utils.text import slugify

from apps.venues.models import Venue

from .validators import validate_fen_positions, validate_pdf


def private_storage() -> FileSystemStorage:
    """Les PDF ne sont jamais servis publiquement : téléchargement par URL signée uniquement."""
    return FileSystemStorage(location=settings.PRIVATE_MEDIA_ROOT)


def lesson_pdf_path(instance, filename: str) -> str:
    return f"courses/{instance.section.course_id}/{uuid.uuid4().hex}.pdf"


class Course(models.Model):
    class Level(models.TextChoices):
        BEGINNER = "beginner", "Débutant"
        INTERMEDIATE = "intermediate", "Intermédiaire"
        ADVANCED = "advanced", "Avancé"

    class Status(models.TextChoices):
        DRAFT = "draft", "Brouillon"
        PUBLISHED = "published", "Publié"
        ARCHIVED = "archived", "Archivé"

    coach = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="courses",
        verbose_name="formateur",
    )
    venue = models.ForeignKey(
        Venue,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="courses",
        verbose_name="bar rattaché",
        help_text="Facultatif : sans bar, la part « bar » revient à la plateforme.",
    )
    title = models.CharField("titre", max_length=150)
    slug = models.SlugField(max_length=170, unique=True, blank=True)
    summary = models.CharField("résumé", max_length=300, blank=True)
    description = models.TextField(blank=True)
    level = models.CharField("niveau", max_length=12, choices=Level.choices, default=Level.BEGINNER)
    cover = models.ImageField(upload_to="courses/", blank=True)
    price_cents = models.PositiveIntegerField("prix (centimes)", default=0)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.DRAFT)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "cours"
        verbose_name_plural = "cours"

    def __str__(self):
        return self.title

    def save(self, *args, **kwargs):
        if not self.slug:
            base = slugify(self.title) or "cours"
            slug, i = base, 1
            while Course.objects.filter(slug=slug).exclude(pk=self.pk).exists():
                i += 1
                slug = f"{base}-{i}"
            self.slug = slug
        super().save(*args, **kwargs)

    @property
    def is_free(self) -> bool:
        return self.price_cents == 0


class Section(models.Model):
    """Section d'apprentissage d'un cours (ex. « Ouvertures », « Finales »)."""

    course = models.ForeignKey(Course, on_delete=models.CASCADE, related_name="sections")
    title = models.CharField("titre", max_length=150)
    position = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["position", "pk"]
        verbose_name = "section"

    def __str__(self):
        return f"{self.course} — {self.title}"


class Lesson(models.Model):
    section = models.ForeignKey(Section, on_delete=models.CASCADE, related_name="lessons")
    title = models.CharField("titre", max_length=150)
    position = models.PositiveSmallIntegerField(default=0)
    objectives = models.TextField("objectifs", blank=True)
    comments = models.TextField("commentaires", blank=True)
    fen_positions = models.JSONField(
        "positions FEN",
        default=list,
        blank=True,
        validators=[validate_fen_positions],
        help_text='Liste de {"fen": "...", "comment": "..."}',
    )
    video_uid = models.CharField("identifiant vidéo (Cloudflare Stream)", max_length=64, blank=True)
    pdf = models.FileField(
        "support PDF",
        storage=private_storage,
        upload_to=lesson_pdf_path,
        blank=True,
        validators=[validate_pdf],
    )
    is_preview = models.BooleanField("aperçu gratuit", default=False)

    class Meta:
        ordering = ["position", "pk"]
        verbose_name = "leçon"

    def __str__(self):
        return self.title

    @property
    def course(self) -> Course:
        return self.section.course


class CourseEnrollment(models.Model):
    """Accès d'un joueur à un cours (acheté ou gratuit)."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="enrollments"
    )
    course = models.ForeignKey(Course, on_delete=models.PROTECT, related_name="enrollments")
    payment = models.ForeignKey(
        "payments.Payment", on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "inscription à un cours"
        constraints = [
            models.UniqueConstraint(fields=["user", "course"], name="unique_enrollment"),
        ]

    def __str__(self):
        return f"{self.user} → {self.course}"
