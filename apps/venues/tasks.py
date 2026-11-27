from celery import shared_task
from django.utils import timezone

from . import billing


@shared_task
def generate_monthly_invoices() -> int:
    """Le 1er du mois : factures du mois précédent."""
    return billing.generate_invoices(billing.previous_month(timezone.localdate()))
