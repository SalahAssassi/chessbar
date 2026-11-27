from django.apps import AppConfig


class TicketingConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.ticketing"
    verbose_name = "Tickets"

    def ready(self):
        from . import receivers, subscriptions  # noqa: F401

        subscriptions.connect_webhooks()

        from apps.payments import services as payments
        from apps.payments.models import SaleType

        from . import services

        payments.register_revoker(SaleType.TICKET_PACK, services.revoke_pack)
