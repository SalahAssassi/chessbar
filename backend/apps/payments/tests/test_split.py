from decimal import Decimal

from django.core.exceptions import ValidationError
from django.test import TestCase

from apps.payments.models import RevenueSplitRule, SaleType
from apps.payments.services import compute_split


class RevenueSplitTests(TestCase):
    """Les règles par défaut sont créées par la migration 0002."""

    def test_default_rules_exist(self):
        self.assertEqual(RevenueSplitRule.objects.count(), len(SaleType))

    def test_ticket_split_venue_and_platform_only(self):
        s = compute_split(1000, SaleType.TOURNAMENT_TICKET)  # 10 €
        self.assertEqual((s.venue, s.platform, s.coach), (700, 300, 0))

    def test_course_split_three_ways(self):
        s = compute_split(2000, SaleType.COURSE)  # 20 €
        self.assertEqual((s.coach, s.venue, s.platform), (1400, 200, 400))

    def test_rounding_cents_go_to_platform(self):
        s = compute_split(999, SaleType.COURSE)
        self.assertEqual(s.coach + s.venue + s.platform, 999)

    def test_admin_change_is_applied(self):
        rule = RevenueSplitRule.objects.get(sale_type=SaleType.TOURNAMENT_TICKET)
        rule.venue_percent, rule.platform_percent = Decimal("80"), Decimal("20")
        rule.save()
        self.assertEqual(compute_split(1000, SaleType.TOURNAMENT_TICKET).venue, 800)

    def test_total_must_be_100(self):
        rule = RevenueSplitRule.objects.get(sale_type=SaleType.COURSE)
        rule.platform_percent = Decimal("50")
        with self.assertRaises(ValidationError):
            rule.save()

    def test_no_coach_share_on_ticket(self):
        rule = RevenueSplitRule.objects.get(sale_type=SaleType.TOURNAMENT_TICKET)
        rule.coach_percent, rule.platform_percent = Decimal("10"), Decimal("20")
        with self.assertRaises(ValidationError):
            rule.save()
