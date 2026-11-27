"""Signaux émis par les paiements, écoutés par les autres modules (tickets, abonnements…).

Envoyés dans la transaction du webhook : si un récepteur échoue, tout est annulé
et Stripe renverra l'événement.
"""

from django.dispatch import Signal

# Envoyé quand un paiement passe à « Payé ». Argument : payment.
payment_paid = Signal()
