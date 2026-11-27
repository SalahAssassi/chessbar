# ChessBar — site web (Next.js)

Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · shadcn/ui (Base UI) · TanStack Query ·
react-hook-form + zod · Framer Motion.

## Démarrer

```powershell
cd web
npm install
copy .env.example .env.local     # facultatif : valeurs par défaut adaptées au dev local
npm run dev                      # http://localhost:3000 (l'API Django doit tourner sur :8000)
```

| Variable               | Rôle                                                     | Défaut                         |
| ---------------------- | -------------------------------------------------------- | ------------------------------ |
| `CHESSBAR_API_URL`     | URL de l'API Django, appelée **côté serveur** uniquement | `http://127.0.0.1:8000/api/v1` |
| `NEXT_PUBLIC_SITE_URL` | URL publique du site (métadonnées, liens)                | `http://localhost:3000`        |

## Qualité

```powershell
npm run lint          # ESLint
npm run typecheck     # next typegen + tsc --noEmit
npm run format:check  # Prettier
npm test              # Vitest
npm run build
```

## Authentification (sécurité)

Le navigateur ne voit **jamais** les jetons JWT :

- `POST /api/auth/login|register|logout` (route handlers Next) appellent l'API Django et
  déposent les jetons dans des cookies `httpOnly`, `SameSite=Lax`, `Secure` en production ;
- tous les appels passent par le relais `/api/backend/<chemin>` qui ajoute le jeton et le
  rafraîchit automatiquement (rotation) ;
- les requêtes non-GET exigent un en-tête `Origin` identique au site (anti-CSRF) ;
- l'IP du visiteur est transmise à l'API (`X-Forwarded-For`) pour la limitation de débit :
  côté Django, régler `DRF_NUM_PROXIES` selon le nombre de proxys devant l'API ;
- `src/proxy.ts` redirige `/espace/*` vers la connexion sans cookie de session
  (contrôle optimiste ; les droits réels sont vérifiés par l'API).

## Organisation

```
src/
├── app/                 pages (App Router) et route handlers (api/)
├── components/
│   ├── chess/           pièces d'échecs en SVG maison
│   ├── layout/          en-tête, pied de page, logo, thème
│   ├── forms/           champs de formulaire accessibles
│   ├── ui/              composants shadcn/ui thémés
│   └── states.tsx       états chargement / erreur / vide
├── hooks/               hooks React Query (utilisateur connecté…)
└── lib/                 client d'API, types, formatage ; lib/server = code serveur uniquement
```

Charte « échiquier élégant » : tokens dans `src/app/globals.css` (thème sombre par défaut,
thème clair), titres en Playfair Display, texte en Inter, contraste AA,
`prefers-reduced-motion` respecté.
