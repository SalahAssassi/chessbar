# Déploiement de ChessBar

Cible : un serveur Linux (VPS) avec Docker, un nom de domaine pointant vers le serveur.

## 1. Préparer le serveur

```bash
git clone https://github.com/SalahAssassi/chessbar.git && cd chessbar
cp .env.example .env    # puis remplir les valeurs ci-dessous (jamais commité)
```

Valeurs obligatoires dans `.env` :

| Variable | Exemple / remarque |
|---|---|
| `DOMAIN` | `chessbar.fr` |
| `DJANGO_SECRET_KEY` | `python -c "import secrets; print(secrets.token_urlsafe(50))"` |
| `DJANGO_ALLOWED_HOSTS` | `chessbar.fr` |
| `CSRF_TRUSTED_ORIGINS` | `https://chessbar.fr` |
| `CORS_ALLOWED_ORIGINS`, `FRONTEND_URL` | `https://chessbar.fr` |
| `POSTGRES_PASSWORD` | mot de passe long et aléatoire |
| `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY` | clés **live** du compte Stripe |
| `STRIPE_WEBHOOK_SECRET` | secret du webhook créé à l'étape 4 |
| `EMAIL_HOST`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`, `DEFAULT_FROM_EMAIL` | serveur SMTP |
| `CLOUDFLARE_*` | compte Cloudflare Stream (vidéos des cours) |
| `FCM_PROJECT_ID`, `FCM_SERVICE_ACCOUNT_JSON` | facultatif : notifications push |
| `LEGAL_*` | identité de l'éditeur (mentions légales) |

## 2. Certificat HTTPS (Let's Encrypt)

```bash
sudo certbot certonly --standalone -d chessbar.fr   # avant le premier démarrage de nginx
```

Renouvellement : `certbot renew --webroot -w infra/certbot` puis
`docker compose -f docker-compose.prod.yml exec nginx nginx -s reload`.

## 3. Démarrer

```bash
docker compose -f docker-compose.prod.yml --env-file .env up -d --build
docker compose -f docker-compose.prod.yml exec backend python manage.py createsuperuser
```

Les migrations et `collectstatic` s'exécutent à chaque démarrage du conteneur `backend`.
Services : `db`, `redis` (non exposés), `backend` (gunicorn), `worker` et `beat` (Celery),
`web` (Next.js), `nginx` (TLS, ports 80/443).

## 4. Stripe

1. Webhook : tableau de bord Stripe → Développeurs → Webhooks → URL
   `https://chessbar.fr/api/v1/payments/webhook/`, événements :
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
   `checkout.session.async_payment_failed`, `checkout.session.expired`, `invoice.paid`,
   `customer.subscription.created|updated|deleted`, `account.updated`, `charge.refunded`,
   `charge.dispute.created`. Copier le secret de signature dans `STRIPE_WEBHOOK_SECRET`.
2. Connect : activer Connect (comptes **Express**, France) dans le tableau de bord.

## 5. Après la mise en ligne

- Se connecter à `/admin/` : la double authentification se configure au premier accès.
- Régler les tarifs (packs, abonnements, prix par joueur facturé aux bars, réduction de
  parrainage) dans l'admin.
- Déposer les CGU / CGV fournies par l'éditeur dans `web/src/content/cgu.md` puis
  reconstruire `web` (voir `backend/DECISIONS.md`, D31).

## Sauvegardes

```bash
docker compose -f docker-compose.prod.yml exec db pg_dump -U chessbar chessbar | gzip > chessbar-$(date +%F).sql.gz
```

Sauvegarder aussi les volumes `media` et `private_media` (photos, PDF de cours).

## Sécurité (résumé)

- Jetons de connexion uniquement en cookies `httpOnly` / `Secure` ; anti-CSRF par origine.
- Limitation de débit par IP réelle (`DRF_NUM_PROXIES=1`, nginx ajoute l'IP du client).
- PDF de cours jamais servis par nginx : uniquement via liens signés et temporaires.
- Images Docker exécutées sans privilèges ; base et cache non exposés sur Internet.
