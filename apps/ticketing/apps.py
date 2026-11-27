from django.apps import AppConfig


class TicketingConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.ticketing"
    verbose_name = "Tickets"

    def ready(self):
        from . import receivers  # noqa: F401
