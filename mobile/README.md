# mobile — application ChessBar (Expo)

Application Android et iPhone de ChessBar, en React Native avec Expo SDK 58 et Expo Router.
Elle utilise la même API que le site (`/api/v1/`). Les paiements passent par Stripe Checkout
dans le navigateur ; l'achat des cours en ligne renvoie vers le site.

## Démarrer (Windows / PowerShell)

```powershell
cd mobile
copy .env.example .env      # puis adapter EXPO_PUBLIC_API_URL (voir ci-dessous)
npm install
npx expo start              # QR code à scanner avec Expo Go, ou « a » pour l'émulateur Android
```

L'API Django doit écouter sur toutes les interfaces pour être joignable depuis le téléphone :
`python manage.py runserver 0.0.0.0:8000`, puis :

- émulateur Android : `EXPO_PUBLIC_API_URL=http://10.0.2.2:8000/api/v1`
- vrai téléphone (même Wi-Fi) : `EXPO_PUBLIC_API_URL=http://<IP du PC>:8000/api/v1`

## Qualité

```powershell
npm run lint
npm run typecheck
npm run format:check
npx expo-doctor
```

## Structure

- `src/app/` : écrans (Expo Router) — `(tabs)/` barre d'onglets, `connexion`, `inscription`
- `src/components/ui.tsx` : composants de base aux couleurs de la charte
- `src/lib/` : client API (jeton JWT renouvelé automatiquement), session, types
- Jetons de connexion stockés dans le trousseau du téléphone (`expo-secure-store`)

## Feuille de route

M1 fondations (fait) · M2 tournois · M3 carte · M4 espace joueur · M5 notifications push ·
M6 académie · M7 espaces bar / organisateur / formateur · M8 publication (EAS, stores).
