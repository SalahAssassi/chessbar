from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from apps.accounts.serializers import validate_avatar as validate_image
from apps.venues.models import Venue

from . import services, validators
from .models import Course, Lesson, Section


class CourseCheckoutSerializer(serializers.Serializer):
    waive_withdrawal = serializers.BooleanField(
        default=False,
        help_text="Accès immédiat demandé et renonciation au droit de rétractation (obligatoire).",
    )


class VenueRefSerializer(serializers.ModelSerializer):
    class Meta:
        model = Venue
        fields = ["slug", "name", "city"]


# --- Catalogue public --------------------------------------------------------------
class CourseListSerializer(serializers.ModelSerializer):
    coach_name = serializers.SerializerMethodField()
    venue = VenueRefSerializer(read_only=True)
    lessons_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = Course
        fields = [
            "id",
            "slug",
            "title",
            "summary",
            "level",
            "cover",
            "price_cents",
            "coach_name",
            "venue",
            "lessons_count",
        ]
        read_only_fields = fields

    def get_coach_name(self, obj) -> str:
        return obj.coach.public_name


class LessonOutlineSerializer(serializers.ModelSerializer):
    has_video = serializers.SerializerMethodField()
    has_pdf = serializers.SerializerMethodField()
    positions_count = serializers.SerializerMethodField()

    class Meta:
        model = Lesson
        fields = ["id", "title", "is_preview", "has_video", "has_pdf", "positions_count"]
        read_only_fields = fields

    def get_has_video(self, obj) -> bool:
        return bool(obj.video_uid)

    def get_has_pdf(self, obj) -> bool:
        return bool(obj.pdf)

    def get_positions_count(self, obj) -> int:
        return len(obj.fen_positions or [])


class SectionOutlineSerializer(serializers.ModelSerializer):
    lessons = LessonOutlineSerializer(many=True, read_only=True)

    class Meta:
        model = Section
        fields = ["id", "title", "position", "lessons"]
        read_only_fields = fields


class CourseDetailSerializer(CourseListSerializer):
    sections = SectionOutlineSerializer(many=True, read_only=True)
    has_access = serializers.SerializerMethodField()

    class Meta(CourseListSerializer.Meta):
        fields = [*CourseListSerializer.Meta.fields, "description", "sections", "has_access"]
        read_only_fields = fields

    def get_has_access(self, obj) -> bool:
        return services.has_access(self.context["request"].user, obj)


class FenPositionSerializer(serializers.Serializer):
    fen = serializers.CharField()
    comment = serializers.CharField(required=False, allow_blank=True)


class LessonContentSerializer(serializers.ModelSerializer):
    """Contenu complet d'une leçon : réservé aux inscrits (ou leçon d'aperçu)."""

    fen_positions = FenPositionSerializer(many=True, read_only=True)
    video_url = serializers.SerializerMethodField()
    pdf_url = serializers.SerializerMethodField()
    course_slug = serializers.CharField(source="section.course.slug", read_only=True)

    class Meta:
        model = Lesson
        fields = [
            "id",
            "course_slug",
            "title",
            "objectives",
            "comments",
            "fen_positions",
            "video_url",
            "pdf_url",
        ]
        read_only_fields = fields

    @extend_schema_field(serializers.URLField(allow_null=True))
    def get_video_url(self, obj):
        return self.context.get("video_url")

    @extend_schema_field(serializers.URLField(allow_null=True))
    def get_pdf_url(self, obj):
        request = self.context["request"]
        if not obj.pdf or not request.user.is_authenticated:
            return None  # le lien signé est nominatif
        token = services.pdf_token(request.user, obj)
        return request.build_absolute_uri(f"/api/v1/academy/lessons/{obj.pk}/pdf/?token={token}")


# --- Espace formateur -------------------------------------------------------------
class CourseManageSerializer(serializers.ModelSerializer):
    venue_id = serializers.PrimaryKeyRelatedField(
        source="venue",
        queryset=Venue.objects.filter(status=Venue.Status.ACTIVE),
        allow_null=True,
        required=False,
    )
    cover = serializers.ImageField(required=False, allow_null=True, validators=[validate_image])

    class Meta:
        model = Course
        fields = [
            "id",
            "slug",
            "title",
            "summary",
            "description",
            "level",
            "cover",
            "price_cents",
            "venue_id",
            "status",
            "created_at",
        ]
        read_only_fields = ["id", "slug", "created_at"]

    def validate(self, attrs):
        status = attrs.get("status", getattr(self.instance, "status", Course.Status.DRAFT))
        if status == Course.Status.PUBLISHED:
            has_lesson = (
                self.instance and Lesson.objects.filter(section__course=self.instance).exists()
            )
            if not has_lesson:
                raise serializers.ValidationError(
                    {"status": "Ajoute au moins une leçon avant de publier le cours."}
                )
        return attrs


class SectionManageSerializer(serializers.ModelSerializer):
    class Meta:
        model = Section
        fields = ["id", "course", "title", "position"]
        read_only_fields = ["id"]

    def validate_course(self, course):
        if not services.owns(self.context["request"].user, course):
            raise serializers.ValidationError("Ce cours ne t'appartient pas.")
        return course


class LessonManageSerializer(serializers.ModelSerializer):
    fen_positions = serializers.JSONField(
        required=False, validators=[validators.validate_fen_positions]
    )
    pdf = serializers.FileField(required=False, allow_null=True)
    has_video = serializers.SerializerMethodField()

    class Meta:
        model = Lesson
        fields = [
            "id",
            "section",
            "title",
            "position",
            "objectives",
            "comments",
            "fen_positions",
            "pdf",
            "is_preview",
            "has_video",
        ]
        read_only_fields = ["id", "has_video"]

    def get_has_video(self, obj) -> bool:
        return bool(obj.video_uid)

    def validate_section(self, section):
        if not services.owns(self.context["request"].user, section.course):
            raise serializers.ValidationError("Cette section ne t'appartient pas.")
        return section

    def validate_pdf(self, upload):
        if upload:
            try:
                validators.validate_pdf(upload)
            except Exception as exc:
                raise serializers.ValidationError(getattr(exc, "messages", [str(exc)])) from exc
        return upload

    def update(self, instance, validated_data):
        if "pdf" in validated_data and instance.pdf:
            instance.pdf.delete(save=False)  # l'ancien support est remplacé ou retiré
        return super().update(instance, validated_data)

    def to_representation(self, instance):
        data = super().to_representation(instance)
        data["pdf"] = bool(instance.pdf)  # jamais l'URL brute du fichier privé
        return data


class VideoUploadSerializer(serializers.Serializer):
    upload_url = serializers.URLField()


class CoachSalesSerializer(serializers.Serializer):
    class CourseSales(serializers.Serializer):
        id = serializers.IntegerField()
        slug = serializers.CharField()
        title = serializers.CharField()
        sales = serializers.IntegerField()
        revenue_cents = serializers.IntegerField()

    total_sales = serializers.IntegerField()
    total_revenue_cents = serializers.IntegerField()
    courses = CourseSales(many=True)
