"""Signaux des tournois, écoutés par les autres modules (tickets, paiements…)."""

from django.dispatch import Signal

# Envoyé dans la transaction de désinscription. Arguments : registration, previous_status.
registration_cancelled = Signal()
