from django.dispatch import receiver

from apps.tournaments.models import Registration
from apps.tournaments.signals import registration_cancelled

from . import services


@receiver(registration_cancelled, dispatch_uid="payments_flag_refund_after_unregister")
def flag_paid_registration(
    sender, registration, previous_status, tournament_cancelled=False, **kwargs
):
    if registration.payment_method == Registration.PaymentMethod.CARD:
        services.flag_refund_after_unregister(registration, tournament_cancelled)
