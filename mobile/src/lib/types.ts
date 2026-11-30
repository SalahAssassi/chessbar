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

export type Wallet = { balance: number };

export type SubscriptionStatus = {
  subscription: { id: number; status: string } | null;
  used_this_month: number;
  remaining_this_month: number;
};
