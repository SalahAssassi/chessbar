from django.apps import AppConfig


class RatingsConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.ratings"
    verbose_name = "Classements"

    def ready(self):
        from . import receivers  # noqa: F401
