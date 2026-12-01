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

- `src/app/` : écrans (Expo Router) — `(tabs)/` barre d'onglets, `tournois/`, `academie/`,
  `classements`, `championnats/`, `joueurs/`, `organisation/`, `profil`, `notifications`
- `src/components/ui.tsx` : composants de base aux couleurs de la charte
- `src/lib/` : client API (jeton JWT renouvelé automatiquement), session, types
- Jetons de connexion stockés dans le trousseau du téléphone (`expo-secure-store`)

## Builds et publication (EAS)

Identifiant de l'app : `fr.chessbar.app` (iOS et Android). Les numéros de build sont gérés
par EAS (`appVersionSource: remote`, incrémentés automatiquement en production).
Les builds `preview` et `production` visent l'API de production `https://chessbar.fr/api/v1`.

```powershell
npx eas-cli@latest login                 # compte Expo (gratuit)
npx eas-cli@latest init                  # relie le projet à EAS (ajoute extra.eas.projectId)
npx eas-cli@latest build -p android --profile preview      # APK installable, sans Google Play
npx eas-cli@latest build -p android --profile development  # build de développement (push)
```

| Profil        | Usage                                                          | Compte nécessaire                                      |
| ------------- | -------------------------------------------------------------- | ------------------------------------------------------ |
| `development` | build de développement (`expo-dev-client`), notifications push | Expo ; iPhone : Apple Developer                        |
| `preview`     | APK Android à installer directement, iOS ad hoc                | Expo ; iPhone : Apple Developer                        |
| `production`  | App Store (`.ipa`) et Google Play (`.aab`)                     | Apple Developer (99 $/an), Google Play (25 $ une fois) |

Envoi aux stores : `npx eas-cli@latest submit -p android` (piste interne) et
`npx eas-cli@latest submit -p ios` (à compléter avec l'identifiant App Store Connect).

## Feuille de route

Fait : M1 fondations · M2 tournois · M3 carte · M4 espace joueur · M5 académie ·
M6 parrainage et badges · M7 boîte de notifications · M8 finitions · M9 profil et compte ·
M10 classements et championnats · M11 espace organisateur · préparation EAS.

Reste : notifications push (development build, compte Apple) · retour dans l'app après un
paiement Stripe (changement backend) · fiches et captures pour les stores · publication.
