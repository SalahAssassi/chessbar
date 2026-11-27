from django.dispatch import receiver

from apps.ticketing.signals import subscription_ended
from apps.tournaments.signals import registration_confirmed

from . import services


@receiver(registration_confirmed, dispatch_uid="notifications_registration_confirmed")
def on_registration_confirmed(sender, registration, **kwargs):
    services.registration_confirmed(registration)


@receiver(subscription_ended, dispatch_uid="notifications_subscription_ended")
def on_subscription_ended(sender, subscription, **kwargs):
    services.subscription_ended(subscription)
