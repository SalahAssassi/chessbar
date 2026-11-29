from django.db.models import Count, Prefetch
from django.http import FileResponse
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import mixins, permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.payments import services as payments
from apps.payments.serializers import CheckoutResponseSerializer

from . import services, video
from .models import Course, CourseEnrollment, Lesson, Section
from .serializers import (
    CoachSalesSerializer,
    CourseCheckoutSerializer,
    CourseDetailSerializer,
    CourseListSerializer,
    CourseManageSerializer,
    LessonContentSerializer,
    LessonManageSerializer,
    SectionManageSerializer,
    VideoUploadSerializer,
)


def _error(exc) -> Response:
    return Response({"detail": str(exc)}, status=getattr(exc, "status_code", 400))


# --- Catalogue public --------------------------------------------------------------
class CourseViewSet(viewsets.ReadOnlyModelViewSet):
    """Catalogue des cours publiés. Achat : POST /courses/{slug}/checkout/."""

    permission_classes = [permissions.AllowAny]
    lookup_field = "slug"
    filterset_fields = ["level", "venue__slug", "venue__city"]

    def get_queryset(self):
        lessons = Lesson.objects.order_by("position", "pk")
        return (
            Course.objects.filter(status=Course.Status.PUBLISHED)
            .select_related("coach", "venue")
            .annotate(lessons_count=Count("sections__lessons"))
            .prefetch_related(
                Prefetch(
                    "sections",
                    queryset=Section.objects.prefetch_related(
                        Prefetch("lessons", queryset=lessons)
                    ),
                )
            )
        )

    def get_serializer_class(self):
        return CourseDetailSerializer if self.action == "retrieve" else CourseListSerializer

    @extend_schema(request=CourseCheckoutSerializer, responses={201: CheckoutResponseSerializer})
    @action(detail=True, methods=["post"], permission_classes=[permissions.IsAuthenticated])
    def checkout(self, request, slug=None):
        data = CourseCheckoutSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        try:
            start = services.start_course_checkout(
                self.get_object(),
                request.user,
                waive_withdrawal=data.validated_data["waive_withdrawal"],
            )
        except (services.AcademyError, payments.PaymentError) as exc:
            return _error(exc)
        return Response(
            {"payment_id": start.payment.pk, "checkout_url": start.checkout_url},
            status=status.HTTP_201_CREATED,
        )

    @extend_schema(request=None, responses={201: None})
    @action(detail=True, methods=["post"], permission_classes=[permissions.IsAuthenticated])
    def enroll(self, request, slug=None):
        """Cours gratuit : accès immédiat."""
        try:
            services.enroll_free(self.get_object(), request.user)
        except services.AcademyError as exc:
            return _error(exc)
        return Response({"detail": "Inscription confirmée."}, status=status.HTTP_201_CREATED)


class MyCoursesView(mixins.ListModelMixin, viewsets.GenericViewSet):
    """Cours auxquels le joueur connecté a accès."""

    serializer_class = CourseListSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return Course.objects.none()
        ids = CourseEnrollment.objects.filter(user=self.request.user).values("course_id")
        return (
            Course.objects.filter(pk__in=ids)
            .select_related("coach", "venue")
            .annotate(lessons_count=Count("sections__lessons"))
        )


class LessonView(APIView):
    """Contenu d'une leçon : vidéo (jeton signé), PDF (lien temporaire), positions FEN."""

    permission_classes = [permissions.AllowAny]

    @extend_schema(responses={200: LessonContentSerializer})
    def get(self, request, pk):
        lesson = get_object_or_404(Lesson.objects.select_related("section__course"), pk=pk)
        if not services.can_view_lesson(request.user, lesson):
            if not request.user.is_authenticated:
                return Response(
                    {"detail": "Connecte-toi pour accéder à cette leçon."},
                    status=status.HTTP_401_UNAUTHORIZED,
                )
            raise PermissionDenied("Achète le cours pour accéder à cette leçon.")
        video_url = None
        if lesson.video_uid:
            try:
                video_url = video.iframe_url(lesson.video_uid)
            except video.VideoUnavailable:
                video_url = None
        context = {"request": request, "video_url": video_url}
        return Response(LessonContentSerializer(lesson, context=context).data)


class LessonPdfView(APIView):
    """Téléchargement d'un PDF de cours par lien signé (10 minutes, nominatif)."""

    authentication_classes: list = []
    permission_classes = [permissions.AllowAny]

    @extend_schema(
        parameters=[OpenApiParameter("token", str, required=True)],
        responses={(200, "application/pdf"): bytes},
    )
    def get(self, request, pk):
        try:
            lesson = services.resolve_pdf_token(request.query_params.get("token", ""), pk)
        except services.AcademyError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        response = FileResponse(
            lesson.pdf.open("rb"),
            as_attachment=True,
            filename=f"{lesson.section.course.slug}-{lesson.pk}.pdf",
            content_type="application/pdf",
        )
        response["Cache-Control"] = "private, no-store"
        response["X-Content-Type-Options"] = "nosniff"
        return response


# --- Espace formateur -------------------------------------------------------------
class IsCourseManager(permissions.BasePermission):
    message = "Réservé aux formateurs."

    def has_permission(self, request, view):
        return services.can_manage_courses(request.user)


class ManageCourseViewSet(viewsets.ModelViewSet):
    """Formateur : ses cours (l'admin voit tout). Suppression = archivage."""

    serializer_class = CourseManageSerializer
    permission_classes = [permissions.IsAuthenticated, IsCourseManager]
    parser_classes = [JSONParser, MultiPartParser, FormParser]
    lookup_field = "slug"

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return Course.objects.none()
        qs = Course.objects.select_related("venue")
        return qs if self.request.user.is_staff else qs.filter(coach=self.request.user)

    def perform_create(self, serializer):
        serializer.save(coach=self.request.user)

    def perform_destroy(self, instance):
        instance.status = Course.Status.ARCHIVED
        instance.save(update_fields=["status", "updated_at"])

    @extend_schema(responses={200: CoachSalesSerializer})
    @action(detail=False, methods=["get"])
    def sales(self, request):
        return Response(CoachSalesSerializer(services.coach_sales(request.user)).data)


class ManageSectionViewSet(viewsets.ModelViewSet):
    serializer_class = SectionManageSerializer
    permission_classes = [permissions.IsAuthenticated, IsCourseManager]
    filterset_fields = ["course"]

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return Section.objects.none()
        qs = Section.objects.select_related("course")
        return qs if self.request.user.is_staff else qs.filter(course__coach=self.request.user)


class ManageLessonViewSet(viewsets.ModelViewSet):
    serializer_class = LessonManageSerializer
    permission_classes = [permissions.IsAuthenticated, IsCourseManager]
    parser_classes = [JSONParser, MultiPartParser, FormParser]
    filterset_fields = ["section", "section__course"]

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return Lesson.objects.none()
        qs = Lesson.objects.select_related("section__course")
        if self.request.user.is_staff:
            return qs
        return qs.filter(section__course__coach=self.request.user)

    def perform_destroy(self, instance):
        if instance.pdf:
            instance.pdf.delete(save=False)
        instance.delete()

    @extend_schema(request=None, responses={201: VideoUploadSerializer})
    @action(detail=True, methods=["post"], url_path="video-upload")
    def video_upload(self, request, pk=None):
        """Renvoie une URL d'envoi direct vers Cloudflare Stream pour la vidéo de la leçon."""
        lesson = self.get_object()
        try:
            upload = video.create_direct_upload(lesson_id=lesson.pk)
        except video.VideoUnavailable as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        lesson.video_uid = upload.video_uid
        lesson.save(update_fields=["video_uid"])
        return Response({"upload_url": upload.upload_url}, status=status.HTTP_201_CREATED)
