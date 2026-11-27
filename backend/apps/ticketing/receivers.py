from django.dispatch import receiver

from apps.payments.models import SaleType
from apps.payments.signals import payment_paid
from apps.tournaments.models import Registration
from apps.tournaments.signals import registration_cancelled

from . import services


@receiver(payment_paid, dispatch_uid="ticketing_on_payment_paid")
def on_payment_paid(sender, payment, **kwargs):
    if payment.sale_type == SaleType.TICKET_PACK:
        services.credit_pack(payment)
    elif payment.sale_type == SaleType.TOURNAMENT_TICKET:
        services.count_unit_ticket(payment)


@receiver(registration_cancelled, dispatch_uid="ticketing_refund_on_unregister")
def on_registration_cancelled(sender, registration, previous_status, **kwargs):
    if (
        registration.payment_method == Registration.PaymentMethod.TICKET
        and previous_status == Registration.Status.CONFIRMED
    ):
        services.refund_ticket(registration)
