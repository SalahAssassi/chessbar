from django.dispatch import receiver

from apps.ticketing.signals import subscription_ended
from apps.tournaments.signals import registration_cancelled, registration_confirmed

from . import services


@receiver(registration_confirmed, dispatch_uid="notifications_registration_confirmed")
def on_registration_confirmed(sender, registration, **kwargs):
    services.registration_confirmed(registration)


@receiver(registration_cancelled, dispatch_uid="notifications_tournament_cancelled")
def on_registration_cancelled(
    sender, registration, previous_status, tournament_cancelled=False, **kwargs
):
    if tournament_cancelled:
        services.tournament_cancelled(registration, previous_status)


@receiver(subscription_ended, dispatch_uid="notifications_subscription_ended")
def on_subscription_ended(sender, subscription, **kwargs):
    services.subscription_ended(subscription)
