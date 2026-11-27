from django.dispatch import receiver

from apps.payments.models import SaleType
from apps.payments.signals import payment_paid
from apps.tournaments.signals import tournament_finished

from . import services


@receiver(payment_paid, dispatch_uid="loyalty_referral_reward")
def on_payment_paid(sender, payment, **kwargs):
    if payment.sale_type == SaleType.SUBSCRIPTION and payment.user_id:
        services.on_subscription_paid(payment)


@receiver(tournament_finished, dispatch_uid="loyalty_badges")
def on_tournament_finished(sender, tournament, **kwargs):
    services.on_tournament_finished(tournament)
