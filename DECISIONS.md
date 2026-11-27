# Décisions à valider (Salah)

Choix pris par l'exécutant quand `AGENTS.md` et le cahier des charges ne tranchaient pas.
Chaque ligne est réversible ; à valider ou corriger.

| # | Module | Décision | Raison |
|---|---|---|---|
| D1 | accounts | À l'inscription, seuls les rôles **joueur** et **bar partenaire** sont au choix. Organisateur et formateur sont attribués par l'admin. | Évite qu'un inconnu crée des tournois ou vende des cours sans contrôle ; le CDC prévoit une candidature pour les organisateurs. |
| D2 | accounts | Suppression de compte = **anonymisation** + désactivation (pas de suppression physique). | Les parties, classements et paiements doivent rester cohérents (obligations comptables). |
| D3 | tournaments | Un tournoi payant ne peut être rejoint **que** via Stripe Checkout (`POST /tournaments/{slug}/checkout/`) ; `register/` est réservé aux tournois gratuits. | Sinon une inscription « en attente de paiement » bloquait une place sans jamais payer. |
| D4 | payments | Le prix du tournoi est stocké en **centimes** (`ticket_price_cents`). | Règle §4.4, cohérence avec Stripe et les packs/abonnements à venir. |
| D5 | payments | Paiement reçu alors que l'inscription a été annulée (ou montant différent) → paiement « À vérifier », aucun reversement ; remboursement par l'admin (A8). | Pas de remboursement automatique sans règle validée. |
| D6 | payments | Seuls les rôles **bar** et **formateur** peuvent ouvrir un compte Stripe Connect. Les reversements attendent que Stripe déclare le compte actif (`account.updated`). | Seuls ces rôles reçoivent une part (§1). |
