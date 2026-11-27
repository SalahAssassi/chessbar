from django.contrib import admin

from .models import Course, CourseEnrollment, Lesson, Section


class SectionInline(admin.TabularInline):
    model = Section
    extra = 0
    show_change_link = True


class LessonInline(admin.StackedInline):
    model = Lesson
    extra = 0
    fields = ("title", "position", "is_preview", "objectives", "fen_positions", "video_uid", "pdf")


@admin.register(Course)
class CourseAdmin(admin.ModelAdmin):
    list_display = ("title", "coach", "venue", "level", "price_cents", "status", "created_at")
    list_filter = ("status", "level", "venue__city")
    search_fields = ("title", "coach__email", "coach__last_name")
    autocomplete_fields = ["coach", "venue"]
    readonly_fields = ("slug", "created_at", "updated_at")
    inlines = [SectionInline]

    def has_delete_permission(self, request, obj=None):
        return False  # un cours vendu reste lié à ses paiements : on l'archive


@admin.register(Section)
class SectionAdmin(admin.ModelAdmin):
    list_display = ("title", "course", "position")
    search_fields = ("title", "course__title")
    inlines = [LessonInline]


@admin.register(CourseEnrollment)
class CourseEnrollmentAdmin(admin.ModelAdmin):
    list_display = ("user", "course", "payment", "created_at")
    search_fields = ("user__email", "course__title")
    autocomplete_fields = ["user", "course"]
    readonly_fields = ("payment", "created_at")
