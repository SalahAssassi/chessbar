from unittest import mock

from apps.academy.models import Course, CourseEnrollment
from apps.accounts.models import AuditLog, User
from apps.payments import gateway
from apps.payments.models import Payment, SaleType, Transfer
from apps.payments.services import RefundError, record_paid_invoice, refund_payment
from apps.payments.tests.test_checkout_webhook import PaymentsBase, fake_session
from apps.ticketing import services as tickets
from apps.ticketing.models import TicketPack, TicketWallet
from apps.tournaments.models import Registration


class RefundBase(PaymentsBase):
    def paid_ticket(self, onboarded=True):
        if onboarded:
            self.owner.stripe_account_id = "acct_bar"
            self.owner.stripe_payouts_enabled = True
            self.owner.save()
        self.start_checkout()
        payment = Payment.objects.get()
        with (
            mock.patch.object(gateway, "get_charge_id", return_value="ch_1"),
            mock.patch.object(gateway, "create_transfer", return_value="tr_1"),
            self.captureOnCommitCallbacks(execute=True),
        ):
            self.post_event(self.completed_event(payment))
        payment.refresh_from_db()
        return payment

    def checkout_for(self, url):
        self.client.force_authenticate(self.player)
        with mock.patch.object(
            gateway,
            "create_checkout_session",
            side_effect=lambda **kw: fake_session(kw["payment_id"]),
        ):
            res = self.client.post(url, {"waive_withdrawal": True}, format="json")
        payment = Payment.objects.get(pk=res.data["payment_id"])
        self.post_event(self.completed_event(payment, event_id=f"evt_{payment.pk}"))
        payment.refresh_from_db()
        return payment


class RefundTests(RefundBase):
    def test_admin_refund_reverses_transfer_and_cancels_registration(self):
        payment = self.paid_ticket()
        self.assertEqual(Transfer.objects.get().status, Transfer.Status.SENT)
        admin_user = User.objects.create_superuser("admin@test.fr", "x")
        self.client.force_login(admin_user)
        with (
            mock.patch.object(gateway, "reverse_transfer", return_value="trr_1") as reverse,
            mock.patch.object(gateway, "create_refund", return_value="re_1") as refund,
        ):
            self.client.post(
                "/admin/payments/payment/", {"action": "refund", "_selected_action": [payment.pk]}
            )
        reverse.assert_called_once_with(
            transfer_id=Transfer.objects.get().pk, stripe_transfer_id="tr_1"
        )
        refund.assert_called_once_with(payment_id=payment.pk, payment_intent_id="pi_123")
        payment.refresh_from_db()
        self.assertEqual((payment.status, payment.stripe_refund_id), ("refunded", "re_1"))
        self.assertEqual(Registration.objects.get().status, Registration.Status.CANCELLED)
        self.assertEqual(Transfer.objects.get().status, Transfer.Status.REVERSED)
        self.assertTrue(AuditLog.objects.filter(action=AuditLog.Action.REFUND).exists())

    def test_refund_is_idempotent(self):
        payment = self.paid_ticket(onboarded=False)
        with mock.patch.object(gateway, "create_refund", return_value="re_1") as refund:
            refund_payment(payment)
            refund_payment(payment)
        refund.assert_called_once()
        # le reversement n'était pas encore parti : annulé sans appel Stripe
        self.assertEqual(Transfer.objects.get().status, Transfer.Status.REVERSED)

    def test_stripe_failure_keeps_payment_paid(self):
        payment = self.paid_ticket(onboarded=False)
        with (
            mock.patch.object(
                gateway, "create_refund", side_effect=gateway.PaymentGatewayError("down")
            ),
            self.assertRaises(RefundError),
        ):
            refund_payment(payment)
        payment.refresh_from_db()
        self.assertEqual(payment.status, Payment.Status.PAID)
        self.assertEqual(Registration.objects.get().status, Registration.Status.CONFIRMED)

    def test_pending_and_subscription_payments_are_refused(self):
        self.start_checkout()
        with self.assertRaises(RefundError):
            refund_payment(Payment.objects.get())
        invoice = record_paid_invoice(
            self.player, sale_type=SaleType.SUBSCRIPTION, amount_cents=1599, invoice_id="in_9"
        )
        with self.assertRaises(RefundError):
            refund_payment(invoice)

    def test_pack_refund_takes_tickets_back(self):
        pack = TicketPack.objects.get(tickets=10)
        payment = self.checkout_for(f"/api/v1/ticketing/packs/{pack.pk}/checkout/")
        self.assertEqual(TicketWallet.objects.get().balance, 11)
        with mock.patch.object(gateway, "create_refund", return_value="re_2"):
            refund_payment(payment)
        wallet = TicketWallet.objects.get()
        self.assertEqual((wallet.balance, wallet.purchased_total), (0, 0))

    def test_pack_refund_refused_when_tickets_used(self):
        pack = TicketPack.objects.get(tickets=10)
        payment = self.checkout_for(f"/api/v1/ticketing/packs/{pack.pk}/checkout/")
        tickets.register_with_ticket(self.tournament, self.player)
        with (
            mock.patch.object(gateway, "create_refund") as refund,
            self.assertRaises(RefundError),
        ):
            refund_payment(payment)
        refund.assert_not_called()

    def test_course_refund_removes_access(self):
        coach = User.objects.create_user("coach@test.fr", "x", role=User.Role.COACH)
        course = Course.objects.create(
            coach=coach, title="Finales", price_cents=2000, status=Course.Status.PUBLISHED
        )
        payment = self.checkout_for(f"/api/v1/academy/courses/{course.slug}/checkout/")
        self.assertTrue(CourseEnrollment.objects.exists())
        with mock.patch.object(gateway, "create_refund", return_value="re_3"):
            refund_payment(payment)
        self.assertFalse(CourseEnrollment.objects.exists())


class RefundWebhookTests(RefundBase):
    def charge_event(self, event_type, **obj):
        return {
            "id": f"evt_{event_type}",
            "type": event_type,
            "data": {"object": {"payment_intent": "pi_123", **obj}},
        }

    def test_refund_done_in_stripe_is_synced(self):
        payment = self.paid_ticket(onboarded=False)
        with mock.patch.object(gateway, "create_refund") as refund:
            self.post_event(self.charge_event("charge.refunded", amount=500, amount_refunded=500))
        refund.assert_not_called()
        payment.refresh_from_db()
        self.assertEqual(payment.status, Payment.Status.REFUNDED)
        self.assertEqual(Registration.objects.get().status, Registration.Status.CANCELLED)

    def test_partial_refund_flagged(self):
        payment = self.paid_ticket(onboarded=False)
        self.post_event(self.charge_event("charge.refunded", amount=500, amount_refunded=200))
        payment.refresh_from_db()
        self.assertEqual(payment.status, Payment.Status.NEEDS_REVIEW)

    def test_dispute_is_flagged_without_losing_status(self):
        payment = self.paid_ticket(onboarded=False)
        self.post_event(self.charge_event("charge.dispute.created", reason="fraudulent"))
        payment.refresh_from_db()
        self.assertTrue(payment.disputed)
        self.assertEqual(payment.status, Payment.Status.PAID)
        self.assertIn("fraudulent", payment.review_reason)
