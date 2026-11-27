from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from apps.venues import billing


class Command(BaseCommand):
    help = "Génère les factures des bars pour un mois (par défaut le mois précédent). Sans doublon."

    def add_arguments(self, parser):
        parser.add_argument("--month", help="Mois AAAA-MM")

    def handle(self, *args, **options):
        try:
            month = billing.parse_month(
                options.get("month"), default=billing.previous_month(timezone.localdate())
            )
        except billing.ReportError as exc:
            raise CommandError(str(exc)) from exc
        created = billing.generate_invoices(month)
        self.stdout.write(f"{created} facture(s) créée(s) pour {billing.month_label(month)}.")
