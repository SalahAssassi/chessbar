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
| D7 | ticketing | Fidélité : **1 ticket offert par tranche de 10 tickets achetés**, packs ET tickets à l'unité payés par carte (pack 10 → 11 tickets, pack 20 → 22). Les tickets offerts ne comptent pas. | « 11e ticket offert après 10 tickets achetés » (CDC). |
| D8 | payments | **Packs et abonnements : 100 % plateforme** à l'achat (règle modifiable dans l'admin) ; aucun reversement au bar quand un ticket du solde est utilisé. ⚠️ À valider en priorité : faut-il reverser une part au bar à chaque ticket utilisé ? | Au moment de l'achat d'un pack, aucun bar n'est connu. |
| D9 | ticketing | Désinscription d'un tournoi payé avec un ticket → ticket rendu au solde. | Symétrie avec l'inscription, aucune perte pour le joueur. |
| D10 | ticketing | Abonnement : **accès immédiat**, 1er paiement **au prorata jusqu'au 1er du mois suivant**, puis renouvellement automatique le 1er (1 mois : 15,99 € ; 3 mois : 41,97 € tous les 3 mois). | Lecture de « début le 1er du mois » sans faire attendre le joueur. |
| D11 | ticketing | « 4 tournois inclus par mois » = 4 tournois **dont la date** tombe dans le mois civil (heure de Paris) ; une désinscription libère la place du quota ; impossible d'utiliser l'abonnement pour un tournoi après sa fin s'il est résilié. | Interprétation la plus simple à expliquer au joueur. |
| D12 | ticketing | Abonnement offert (admin) : actif jusqu'à la fin du mois en cours + (N − 1) mois, sans renouvellement. | « Offrir manuellement des abonnements » (CDC). |
| D13 | academy | Vidéos sur **Cloudflare Stream** (URLs signées RS256, envoi direct par le formateur). PDF stockés hors de `MEDIA_ROOT`, servis uniquement par **lien signé nominatif de 10 min**, revérifié au téléchargement. | Cloudflare : jeton signé localement, pas d'appel réseau à chaque lecture. En prod, le stockage privé peut passer sur S3 sans changer l'API. |
| D14 | academy | Un cours ne peut être publié qu'avec **au moins une leçon** ; suppression = archivage ; cours gratuits possibles (prix 0) ; leçon « aperçu » visible sans achat. | Évite des fiches vides en vente et garde le lien avec les paiements. |
| D15 | ratings | Elo **continu** (pas de remise à zéro par saison), départ 1200, K = 40 (30 premières parties) / 20 / 10 (≥ 2400). Classement de saison, ville ou bar = joueurs ayant joué une partie classée dans ce périmètre, triés par Elo. | Standard FIDE simplifié ; la ville est celle du bar où l'on a joué, pas la ville déclarée. |
| D16 | accounts | Nom public = « Prénom N. » (jamais l'email) dans classements, profils et tournois. | RGPD : données minimales. Correction d'une fuite d'email dans les classements de tournoi. |
| D17 | ratings | « Météo » (CDC, statistiques) **non implémentée** : besoin à préciser. | Aucune source ni définition dans le CDC. |
| D18 | loyalty | Parrainage : le parrain reçoit **5 € (réglable)** crédités sur son solde client Stripe, déduits automatiquement de sa prochaine facture d'abonnement, au **1er abonnement payé** du filleul (une seule fois). Le filleul n'a pas de réduction. | CDC : « réduction pour le parrain si le filleul prend un abonnement » ; montant non précisé. |
| D19 | loyalty | Badges évalués à la fin de chaque tournoi (5/10/20 tournois terminés, pic Elo ≥ 1300). « Champion de bar » = meilleur Elo du bar sur la saison, attribué par l'action admin « Clôturer » sur la saison. « Joueur légendaire » = attribution manuelle (admin). | Le Tournoi des Légendes n'est pas encore modélisé. |
| D20 | loyalty | La carte joueur renvoie l'URL du profil public ; le **QR code est généré côté front**. | Aucune dépendance serveur supplémentaire. |
| D21 | venues | Joueurs facturés au bar = **inscriptions confirmées** aux tournois du bar ayant eu lieu dans le mois (hors annulés) ; un joueur venu deux fois compte deux fois. Facture = joueurs × tarif (1 € par défaut, réglable). | « Bar facturé en fin de mois = nb joueurs × tarif unitaire » (CDC). |
| D22 | venues | Factures générées le 1er du mois à 3 h (Celery) ou par `manage.py generate_venue_invoices --month AAAA-MM` ; le règlement est **marqué à la main** dans l'admin (pas de prélèvement automatique). | Le mode de paiement des bars n'est pas défini. |
| D23 | venues | Seuls les comptes « bar partenaire » (ou admin) créent une fiche bar ; SIRET et consommation moyenne visibles du seul propriétaire. | Sécurité / données de gestion. |
