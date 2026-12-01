/** Types des réponses de l'API ChessBar (miroir des serializers Django, comme web/src/lib/types.ts). */

export type Role = 'player' | 'organizer' | 'venue_owner' | 'coach' | 'admin';

export type Me = {
  id: number;
  public_id: string;
  email: string;
  first_name: string;
  last_name: string;
  city: string;
  phone: string;
  avatar: string | null;
  role: Role;
  marketing_opt_in: boolean;
  accepted_terms_at: string | null;
  date_joined: string;
};

export const ROLE_LABELS: Record<Role, string> = {
  player: 'Joueur',
  organizer: 'Organisateur',
  venue_owner: 'Bar partenaire',
  coach: 'Formateur',
  admin: 'Administrateur',
};

// --- Tournois (M2) ------------------------------------------------------------------------------

export type VenueRef = {
  id: number;
  slug: string;
  name: string;
  city: string;
  address: string;
  latitude: string | null;
  longitude: string | null;
};

export type TournamentStatus = 'draft' | 'published' | 'ongoing' | 'finished' | 'cancelled';

export type FinalKind = 'city_championship' | 'legends';

export type FinalInfo = { id: number; kind: FinalKind; kind_label: string; city: string };

export type Tournament = {
  id: number;
  slug: string;
  title: string;
  description: string;
  cover: string | null;
  venue: VenueRef;
  starts_at: string;
  registration_deadline: string | null;
  max_players: number;
  spots_left: number;
  registration_open: boolean;
  ticket_price_cents: number;
  time_control: string;
  format: 'auto' | 'round_robin' | 'swiss';
  swiss_rounds: number;
  status: TournamentStatus;
  venue_approved: boolean;
  /** Phase finale de saison : tournoi réservé aux joueurs qualifiés. */
  final: FinalInfo | null;
};

export type MyQualification = {
  reason: 'city_top' | 'bar_champion' | 'title_holder';
  reason_label: string;
  rank: number | null;
  free_entry: boolean;
};

export type Game = {
  id: number;
  board: number;
  white: number;
  white_name: string;
  black: number | null;
  black_name: string | null;
  result: '' | '1-0' | '0-1' | '1/2-1/2' | 'bye';
};

export type Round = { number: number; is_complete: boolean; games: Game[] };

export type StandingRow = {
  rank: number;
  player_id: number;
  name: string;
  points: number;
  buchholz: number;
  wins: number;
};

export type PaymentMethod = 'free' | 'card' | 'ticket' | 'subscription';

export type MyRegistration = {
  status: 'pending_payment' | 'confirmed' | 'cancelled';
  payment_method: PaymentMethod;
  created_at: string;
};

export type Wallet = {
  balance: number;
  purchased_total: number;
  /** Tickets à acheter avant le prochain ticket offert (un offert tous les 10). */
  tickets_until_free: number;
};

export type Plan = {
  id: number;
  name: string;
  months: number;
  price_cents: number;
  monthly_price_cents: number;
  tournaments_per_month: number;
};

export type TicketPack = {
  id: number;
  name: string;
  tickets: number;
  price_cents: number;
  unit_price_cents: number;
};

export type SubscriptionStatus = {
  subscription: {
    id: number;
    plan: Plan;
    status: string;
    current_period_start: string | null;
    current_period_end: string | null;
    cancel_at_period_end: boolean;
    renews: boolean;
    is_gift: boolean;
  } | null;
  used_this_month: number;
  remaining_this_month: number;
};

export type RegistrationWithTournament = MyRegistration & { tournament: Tournament };

// --- Espace joueur (M4) ---------------------------------------------------------------------

export type Summary = {
  games: number;
  wins: number;
  draws: number;
  losses: number;
  win_rate: number;
};

export type PlayerStats = {
  name: string;
  public_id: string;
  rating: number;
  peak_rating: number;
  overall: Summary;
  as_white: Summary;
  as_black: Summary;
  tournaments: number;
  strongest_win: { name: string; rating: number } | null;
  most_frequent_opponent: { name: string; games: number } | null;
  history: { played_at: string; rating: number }[];
};

export type Badge = { code: string; name: string; description: string; icon: string };

export type UserBadge = {
  badge: Badge;
  venue: string | null;
  season: string | null;
  awarded_at: string;
};

export type PlayerCard = {
  public_id: string;
  name: string;
  rating: number;
  profile_url: string;
  badges: UserBadge[];
};

export type ReferralSummary = {
  code: string;
  link: string;
  referrals: number;
  rewarded: number;
  total_reward_cents: number;
  /** Réduction accordée au parrain au premier abonnement d'un filleul. */
  reward_cents: number;
};

// --- Classements et championnats (M10) --------------------------------------------------------

export type Season = { id: number; name: string; starts_on: string; ends_on: string };

export type LeaderboardRow = {
  rank: number;
  public_id: string;
  name: string;
  rating: number;
  games: number;
};

export type PublicPlayer = { name: string; public_id: string };

export type SeasonFinal = {
  id: number;
  kind: FinalKind;
  kind_label: string;
  city: string;
  season: number;
  season_name: string;
  tournament: {
    slug: string;
    title: string;
    starts_at: string;
    status: TournamentStatus;
    ticket_price_cents: number;
    venue_name: string;
    venue_city: string;
  };
  winner: PublicPlayer | null;
  qualifiers_count: number;
};

export type SeasonFinalDetail = SeasonFinal & {
  qualifications: {
    player: PublicPlayer;
    reason: MyQualification['reason'];
    reason_label: string;
    rank: number | null;
    rating: number;
    venue_name: string | null;
  }[];
};

// --- Organisation (M11) -----------------------------------------------------------------------

/** Bar de la carte (venues/map), utilisé pour choisir le lieu d'un tournoi. */
export type VenuePin = {
  id: number;
  slug: string;
  name: string;
  city: string;
  address: string;
  latitude: number;
  longitude: number;
  upcoming_tournaments: number;
};
