from django.apps import AppConfig


class AcademyConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.academy"
    verbose_name = "Académie"

    def ready(self):
        from apps.payments import services as payments
        from apps.payments.models import SaleType

        from . import services

        payments.register_fulfiller(SaleType.COURSE, services.fulfill_course)
        payments.register_revoker(SaleType.COURSE, services.revoke_course)
