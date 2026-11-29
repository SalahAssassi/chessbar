"""Logique métier de l'académie : accès aux cours, achat, téléchargement des PDF, ventes."""

from django.conf import settings
from django.core import signing
from django.db import IntegrityError, transaction
from django.db.models import Count, Q, Sum
from django.utils import timezone

from apps.payments import services as payments
from apps.payments.models import Payment, SaleType

from .models import Course, CourseEnrollment, Lesson

PDF_SALT = "academy.lesson-pdf"
MANAGER_ROLES = {"coach", "admin"}


class AcademyError(Exception):
    """Erreur métier affichée telle quelle à l'utilisateur."""

    status_code = 400


# --- Droits ---------------------------------------------------------------------
def can_manage_courses(user) -> bool:
    return user.is_authenticated and (user.is_staff or user.role in MANAGER_ROLES)


def owns(user, course: Course) -> bool:
    return user.is_authenticated and (user.is_staff or course.coach_id == user.id)


def has_access(user, course: Course) -> bool:
    if not user.is_authenticated:
        return False
    if owns(user, course):
        return True
    return CourseEnrollment.objects.filter(user=user, course=course).exists()


def can_view_lesson(user, lesson: Lesson) -> bool:
    course = lesson.section.course
    if has_access(user, course):
        return True
    return lesson.is_preview and course.status == Course.Status.PUBLISHED


# --- Inscription / achat ---------------------------------------------------------
def _check_purchasable(course: Course, user) -> None:
    if course.status != Course.Status.PUBLISHED:
        raise AcademyError("Ce cours n'est pas disponible.")
    if has_access(user, course):
        raise AcademyError("Tu as déjà accès à ce cours.")


def enroll_free(course: Course, user) -> CourseEnrollment:
    _check_purchasable(course, user)
    if not course.is_free:
        raise AcademyError("Ce cours est payant : passe par le paiement.")
    try:
        return CourseEnrollment.objects.create(user=user, course=course)
    except IntegrityError as exc:
        raise AcademyError("Tu as déjà accès à ce cours.") from exc


WAIVER_REQUIRED = (
    "Coche la case pour accéder au cours tout de suite et renoncer à ton droit de rétractation."
)


def start_course_checkout(
    course: Course, user, *, waive_withdrawal: bool = False
) -> payments.CheckoutStart:
    """Achat d'un cours. Contenu numérique fourni immédiatement : l'acheteur doit accepter
    l'accès immédiat et renoncer à son droit de rétractation (accord horodaté)."""
    _check_purchasable(course, user)
    if course.is_free:
        raise AcademyError("Ce cours est gratuit : inscris-toi directement.")
    if not waive_withdrawal:
        raise AcademyError(WAIVER_REQUIRED)
    payment = payments.create_pending_payment(
        user,
        sale_type=SaleType.COURSE,
        amount_cents=course.price_cents,
        has_venue=course.venue_id is not None,
        course=course,
        withdrawal_waived_at=timezone.now(),
    )
    return payments.open_checkout(
        payment,
        product_name=f"Cours — {course.title}",
        return_path=f"academie/{course.slug}",
    )


def fulfill_course(payment: Payment) -> None:
    """Paiement d'un cours confirmé par Stripe : ouvre l'accès."""
    with transaction.atomic():
        _, created = CourseEnrollment.objects.get_or_create(
            user=payment.user, course=payment.course, defaults={"payment": payment}
        )
    if not created:
        raise payments.FulfillmentRejected("Le joueur avait déjà accès à ce cours.")


# --- PDF : liens signés et temporaires ---------------------------------------------
def pdf_token(user, lesson: Lesson) -> str:
    return signing.TimestampSigner(salt=PDF_SALT).sign(f"{lesson.pk}:{user.pk}")


def resolve_pdf_token(token: str, lesson_id: int):
    """Renvoie l'utilisateur du lien s'il est valide, récent et toujours autorisé."""
    from apps.accounts.models import User

    try:
        value = signing.TimestampSigner(salt=PDF_SALT).unsign(
            token, max_age=settings.PRIVATE_DOWNLOAD_MAX_AGE
        )
    except signing.BadSignature as exc:
        raise AcademyError("Lien de téléchargement invalide ou expiré.") from exc
    token_lesson, user_id = value.split(":")
    if int(token_lesson) != lesson_id:
        raise AcademyError("Lien de téléchargement invalide ou expiré.")
    user = User.objects.filter(pk=user_id, is_active=True).first()
    lesson = Lesson.objects.select_related("section__course").filter(pk=lesson_id).first()
    if user is None or lesson is None or not lesson.pdf or not can_view_lesson(user, lesson):
        raise AcademyError("Tu n'as pas accès à ce document.")
    return lesson


# --- Ventes du formateur -----------------------------------------------------------
def coach_sales(user) -> dict:
    paid = Q(payments__status=Payment.Status.PAID)
    rows = (
        Course.objects.filter(coach=user)
        .annotate(
            sales=Count("payments", filter=paid),
            revenue_cents=Sum("payments__coach_amount_cents", filter=paid, default=0),
        )
        .values("id", "slug", "title", "sales", "revenue_cents")
    )
    rows = list(rows)
    return {
        "total_sales": sum(r["sales"] for r in rows),
        "total_revenue_cents": sum(r["revenue_cents"] for r in rows),
        "courses": rows,
    }


def revoke_course(payment: Payment) -> None:
    """Remboursement d'un cours : l'accès acheté avec ce paiement est retiré."""
    CourseEnrollment.objects.filter(payment=payment).delete()
