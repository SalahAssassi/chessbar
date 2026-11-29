# ChessBar — plateforme SaaS d'échecs

Tournois d'échecs dans les bars et cafés, billetterie et abonnements, classement Elo,
académie vidéo payante, et paiement partagé entre formateur, bar et plateforme
(Stripe Connect).

## Structure

```
chessbar/
├── backend/            API Django + DRF (voir backend/README.md)
├── web/                front Next.js (voir web/README.md)
├── mobile/             app Android / iPhone (Expo), voir mobile/README.md
├── infra/nginx/        reverse proxy de production
├── docs/               cahier des charges (non versionné)
├── .github/workflows/  CI : lint + tests backend, front et mobile à chaque push
└── docker-compose.yml  Postgres (5544) + Redis (6380) + backend + worker
```

## Démarrer en local (Windows / PowerShell)

Prérequis : Python 3.13, Node 20+, Docker Desktop, Git.

```powershell
copy .env.example .env        # puis renseigner les valeurs (jamais commité)
docker compose up -d db redis
```

- Backend : [backend/README.md](backend/README.md) — API sur http://127.0.0.1:8000, Swagger sur `/api/docs/`
- Front : [web/README.md](web/README.md) — site sur http://localhost:3000

Générer une clé secrète Django :
```powershell
python -c "import secrets; print(secrets.token_urlsafe(50))"
```

## Organisation du travail

- `AGENTS.md` (hors dépôt) : rôles Codex (planification, relecture) / Claude Code (exécution),
  règles absolues et Definition of Done.
- Branche de travail : `develop` ; `main` reçoit uniquement des versions validées.
- Décisions métier en attente de validation : [backend/DECISIONS.md](backend/DECISIONS.md).
