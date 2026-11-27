"""Appels à l'API Stripe, regroupés ici pour être simulés dans les tests.

Chaque appel qui crée quelque chose chez Stripe porte une clé d'idempotence dérivée de
l'identifiant local (paiement, reversement) : un nouvel essai ne crée jamais de doublon.
"""

import json
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

import stripe
from django.conf import settings

# Tolérance (secondes) sur l'horodatage de la signature d'un webhook : protège du rejeu
WEBHOOK_TOLERANCE_SECONDS = 300


class PaymentGatewayError(Exception):
    """Stripe est injoignable, mal configuré ou a refusé l'opération."""


class WebhookConfigurationError(Exception):
    """Le secret de signature des webhooks n'est pas configuré."""


class WebhookSignatureError(Exception):
    """Signature absente, invalide ou trop ancienne : le webhook est rejeté."""


@dataclass(frozen=True)
class CheckoutSession:
    id: str
    url: str
    expires_at: datetime


def _api_key() -> str:
    if not settings.STRIPE_SECRET_KEY:
        raise PaymentGatewayError("Stripe n'est pas configuré (clé secrète absente).")
    return settings.STRIPE_SECRET_KEY


def _error_label(exc: stripe.StripeError) -> str:
    return f"Stripe : {getattr(exc, 'code', None) or type(exc).__name__}"


def create_checkout_session(
    *,
    payment_id: int,
    sale_type: str,
    amount_cents: int,
    currency: str,
    product_name: str,
    success_url: str,
    cancel_url: str,
    customer_email: str,
) -> CheckoutSession:
    metadata = {"payment_id": str(payment_id), "sale_type": sale_type}
    try:
        session = stripe.checkout.Session.create(
            api_key=_api_key(),
            idempotency_key=f"chessbar-checkout-{payment_id}",
            mode="payment",
            line_items=[
                {
                    "quantity": 1,
                    "price_data": {
                        "currency": currency,
                        "unit_amount": amount_cents,
                        "product_data": {"name": product_name},
                    },
                }
            ],
            client_reference_id=str(payment_id),
            metadata=metadata,
            payment_intent_data={
                "metadata": metadata,
                "transfer_group": f"payment-{payment_id}",
            },
            customer_email=customer_email or None,
            success_url=success_url,
            cancel_url=cancel_url,
        )
    except stripe.StripeError as exc:
        raise PaymentGatewayError(_error_label(exc)) from exc
    return CheckoutSession(
        id=session.id,
        url=session.url,
        expires_at=datetime.fromtimestamp(session.expires_at, tz=UTC),
    )


def get_charge_id(payment_intent_id: str) -> str:
    """Charge réellement encaissée : sert de `source_transaction` aux reversements."""
    if not payment_intent_id:
        raise PaymentGatewayError("Paiement Stripe inconnu (payment_intent absent).")
    try:
        intent = stripe.PaymentIntent.retrieve(payment_intent_id, api_key=_api_key())
    except stripe.StripeError as exc:
        raise PaymentGatewayError(_error_label(exc)) from exc
    charge = intent.latest_charge
    if not charge:
        raise PaymentGatewayError("Aucune charge Stripe associée au paiement.")
    return charge if isinstance(charge, str) else charge.id


def create_transfer(
    *,
    transfer_id: int,
    payment_id: int,
    amount_cents: int,
    currency: str,
    destination: str,
    source_transaction: str,
) -> str:
    try:
        transfer = stripe.Transfer.create(
            api_key=_api_key(),
            idempotency_key=f"chessbar-transfer-{transfer_id}",
            amount=amount_cents,
            currency=currency,
            destination=destination,
            source_transaction=source_transaction,
            transfer_group=f"payment-{payment_id}",
            metadata={"transfer_id": str(transfer_id), "payment_id": str(payment_id)},
        )
    except stripe.StripeError as exc:
        raise PaymentGatewayError(_error_label(exc)) from exc
    return transfer.id


def parse_webhook_event(payload: bytes, signature: str | None) -> dict[str, Any]:
    """Vérifie la signature Stripe puis renvoie l'événement sous forme de dictionnaire."""
    secret = settings.STRIPE_WEBHOOK_SECRET
    if not secret:
        raise WebhookConfigurationError("Secret de webhook Stripe absent.")
    try:
        stripe.WebhookSignature.verify_header(
            payload, signature, secret, tolerance=WEBHOOK_TOLERANCE_SECONDS
        )
    except stripe.SignatureVerificationError as exc:
        raise WebhookSignatureError(str(exc)) from exc
    try:
        event = json.loads(payload)
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise WebhookSignatureError("Corps de webhook illisible.") from exc
    if not isinstance(event, dict) or not {"id", "type", "data"} <= event.keys():
        raise WebhookSignatureError("Événement Stripe mal formé.")
    return event


# --- Stripe Connect (comptes Express des bars et formateurs) ---------------------
def create_express_account(*, user_id: int, email: str) -> str:
    """Compte Connect Express (France) capable de recevoir des reversements."""
    try:
        account = stripe.Account.create(
            api_key=_api_key(),
            idempotency_key=f"chessbar-account-{user_id}",
            type="express",
            country="FR",
            email=email or None,
            capabilities={"transfers": {"requested": True}},
            metadata={"user_id": str(user_id)},
        )
    except stripe.StripeError as exc:
        raise PaymentGatewayError(_error_label(exc)) from exc
    return account.id


def create_onboarding_link(*, account_id: str, refresh_url: str, return_url: str) -> str:
    """Lien à usage unique vers le formulaire d'onboarding Stripe (pas d'idempotence : jetable)."""
    try:
        link = stripe.AccountLink.create(
            api_key=_api_key(),
            account=account_id,
            refresh_url=refresh_url,
            return_url=return_url,
            type="account_onboarding",
        )
    except stripe.StripeError as exc:
        raise PaymentGatewayError(_error_label(exc)) from exc
    return link.url


def payouts_enabled(account: dict[str, Any]) -> bool:
    """Un compte peut recevoir des reversements quand la capacité « transfers » est active."""
    capabilities = account.get("capabilities") or {}
    return capabilities.get("transfers") == "active" and bool(account.get("payouts_enabled"))


# --- Stripe Billing (abonnements) ---------------------------------------------------
def create_customer(*, user_id: int, email: str, name: str) -> str:
    try:
        customer = stripe.Customer.create(
            api_key=_api_key(),
            idempotency_key=f"chessbar-customer-{user_id}",
            email=email or None,
            name=name or None,
            metadata={"user_id": str(user_id)},
        )
    except stripe.StripeError as exc:
        raise PaymentGatewayError(_error_label(exc)) from exc
    return customer.id


def create_subscription_checkout(
    *,
    customer_id: str,
    plan_id: int,
    user_id: int,
    product_name: str,
    amount_cents: int,
    currency: str,
    interval_months: int,
    billing_cycle_anchor: datetime,
    success_url: str,
    cancel_url: str,
) -> CheckoutSession:
    """Checkout en mode abonnement : prorata jusqu'à l'ancre, puis renouvellement à l'ancre."""
    metadata = {"user_id": str(user_id), "plan_id": str(plan_id)}
    try:
        session = stripe.checkout.Session.create(
            api_key=_api_key(),
            mode="subscription",
            customer=customer_id,
            line_items=[
                {
                    "quantity": 1,
                    "price_data": {
                        "currency": currency,
                        "unit_amount": amount_cents,
                        "recurring": {"interval": "month", "interval_count": interval_months},
                        "product_data": {"name": product_name},
                    },
                }
            ],
            client_reference_id=str(user_id),
            metadata=metadata,
            subscription_data={
                "metadata": metadata,
                "billing_cycle_anchor": int(billing_cycle_anchor.timestamp()),
                "proration_behavior": "create_prorations",
            },
            success_url=success_url,
            cancel_url=cancel_url,
        )
    except stripe.StripeError as exc:
        raise PaymentGatewayError(_error_label(exc)) from exc
    return CheckoutSession(
        id=session.id,
        url=session.url,
        expires_at=datetime.fromtimestamp(session.expires_at, tz=UTC),
    )


def set_cancel_at_period_end(subscription_id: str, cancel: bool) -> None:
    try:
        stripe.Subscription.modify(subscription_id, api_key=_api_key(), cancel_at_period_end=cancel)
    except stripe.StripeError as exc:
        raise PaymentGatewayError(_error_label(exc)) from exc


def credit_customer_balance(
    *, customer_id: str, amount_cents: int, reference: str, description: str
) -> str:
    """Crédit sur le solde client Stripe : déduit automatiquement de la prochaine facture."""
    try:
        txn = stripe.Customer.create_balance_transaction(
            customer_id,
            api_key=_api_key(),
            idempotency_key=f"chessbar-credit-{reference}",
            amount=-amount_cents,  # négatif = crédit en faveur du client
            currency="eur",
            description=description,
        )
    except stripe.StripeError as exc:
        raise PaymentGatewayError(_error_label(exc)) from exc
    return txn.id


def create_refund(*, payment_id: int, payment_intent_id: str) -> str:
    """Remboursement intégral (idempotent : un seul remboursement par paiement)."""
    try:
        refund = stripe.Refund.create(
            api_key=_api_key(),
            idempotency_key=f"chessbar-refund-{payment_id}",
            payment_intent=payment_intent_id,
            metadata={"payment_id": str(payment_id)},
        )
    except stripe.StripeError as exc:
        raise PaymentGatewayError(_error_label(exc)) from exc
    return refund.id


def reverse_transfer(*, transfer_id: int, stripe_transfer_id: str) -> str:
    """Reprend au bénéficiaire un reversement déjà envoyé (avant de rembourser l'acheteur)."""
    try:
        reversal = stripe.Transfer.create_reversal(
            stripe_transfer_id,
            api_key=_api_key(),
            idempotency_key=f"chessbar-reversal-{transfer_id}",
        )
    except stripe.StripeError as exc:
        raise PaymentGatewayError(_error_label(exc)) from exc
    return reversal.id
