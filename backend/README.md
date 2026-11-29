# ChessBar — API (backend)

Django 5.1 · Django REST Framework · SimpleJWT · Celery + Redis · Stripe (Checkout, Billing, Connect).

## Démarrer en local (Windows / PowerShell)

```powershell
# 1. Base et cache (depuis la racine du projet, là où se trouve docker-compose.yml)
docker compose up -d db redis          # Postgres :5544, Redis :6380

# 2. Environnement Python
cd backend
python -m venv .venv
.venv\Scripts\pip install -r requirements.txt -r requirements-dev.txt

# 3. Configuration : copier ..\.env.example en ..\.env et le remplir (jamais commité)
.venv\Scripts\python manage.py migrate
.venv\Scripts\python manage.py createsuperuser
.venv\Scripts\python manage.py runserver

# 4. Tâches de fond (autre terminal)
.venv\Scripts\celery -A config worker -B -l info --pool=solo
```

- API : http://127.0.0.1:8000/api/v1/ — documentation Swagger : http://127.0.0.1:8000/api/docs/
- Admin : http://127.0.0.1:8000/admin/ (double authentification TOTP obligatoire pour le staff ;
  `ADMIN_2FA_REQUIRED=False` dans `.env` pour la désactiver en développement)
- Webhook Stripe local :
  `stripe listen --forward-to localhost:8000/api/v1/payments/webhook/`
  (événements utilisés : `checkout.session.*`, `invoice.paid`, `customer.subscription.*`,
  `account.updated`, `charge.refunded`, `charge.dispute.created`)

## Qualité

```powershell
.venv\Scripts\python -m ruff check .
.venv\Scripts\python -m ruff format --check .
.venv\Scripts\python manage.py makemigrations --check --dry-run
.venv\Scripts\python manage.py test apps        # réglages config.settings.test, Stripe simulé
```

La CI (`.github/workflows/ci.yml`) lance les mêmes commandes, plus `check --deploy`.

## Modules

| App | Rôle |
|---|---|
| `accounts` | Comptes (login email), profil, RGPD (export, suppression), candidatures organisateur, 2FA admin, journal d'audit, tableau de bord |
| `venues` | Bars partenaires, facturation mensuelle, rapports PDF/CSV, widget iframe |
| `tournaments` | Tournois, validation par le bar, inscriptions, Round Robin / suisse, résultats, classement |
| `payments` | Répartition (`RevenueSplitRule`), Checkout, webhook idempotent, reversements Connect, remboursements |
| `ticketing` | Packs de tickets, fidélité, abonnements Stripe Billing (quota mensuel) |
| `academy` | Cours → sections → leçons (vidéo Cloudflare signée, PDF privés, positions FEN) |
| `ratings` | Elo interne, saisons, classements ville / bar / saison, statistiques |
| `loyalty` | Parrainage (crédit Stripe), badges, carte joueur |
| `notifications` | Emails, push FCM, rappels, campagnes |
| `championships` | Phases finales de saison : championnats de ville (top 12) et Tournoi des Légendes, qualifiés, vainqueur |

Règles de conception :
- logique métier dans `services.py`, vues fines, serializers explicites ;
- montants en **centimes** ; tout appel Stripe porte une clé d'idempotence ;
- les modules communiquent par **signaux** (`payment_paid`, `registration_confirmed`, …) et
  par registres (`register_fulfiller`, `register_revoker`, `register_event_handler`) ;
- erreurs d'API au format `{"detail": "...", "errors": {...}}`.

## Tâches planifiées (Celery beat)

| Tâche | Fréquence |
|---|---|
| Factures des bars du mois précédent | le 1er du mois à 3 h |
| Rappels de tournoi (24 h avant) | toutes les heures |
| Campagnes planifiées | toutes les 5 minutes |
| Expiration des abonnements offerts | toutes les heures |

Commande manuelle : `python manage.py generate_venue_invoices --month 2027-03`.

## Décisions métier

Les choix pris en l'absence de règle explicite sont listés dans [DECISIONS.md](DECISIONS.md)
et doivent être validés.
