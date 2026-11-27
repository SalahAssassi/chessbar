from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import (
    CourseViewSet,
    LessonPdfView,
    LessonView,
    ManageCourseViewSet,
    ManageLessonViewSet,
    ManageSectionViewSet,
    MyCoursesView,
)

app_name = "academy"

router = DefaultRouter()
router.register("courses", CourseViewSet, basename="course")
router.register("my-courses", MyCoursesView, basename="my-course")
router.register("manage/courses", ManageCourseViewSet, basename="manage-course")
router.register("manage/sections", ManageSectionViewSet, basename="manage-section")
router.register("manage/lessons", ManageLessonViewSet, basename="manage-lesson")

urlpatterns = [
    path("lessons/<int:pk>/", LessonView.as_view(), name="lesson"),
    path("lessons/<int:pk>/pdf/", LessonPdfView.as_view(), name="lesson-pdf"),
    *router.urls,
]
