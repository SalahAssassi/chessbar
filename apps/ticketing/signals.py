"""Signaux des abonnements."""

from django.dispatch import Signal

# Envoyé quand un abonnement passe à « Terminé ». Argument : subscription.
subscription_ended = Signal()
