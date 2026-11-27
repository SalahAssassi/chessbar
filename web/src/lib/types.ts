/** Types des réponses de l'API ChessBar (miroir des serializers Django). */

export type Role = "player" | "organizer" | "venue_owner" | "coach" | "admin";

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

export type VenueRef = {
  id: number;
  slug: string;
  name: string;
  city: string;
  address: string;
  latitude: string | null;
  longitude: string | null;
};

export type Venue = VenueRef & {
  description: string;
  cover: string | null;
  postal_code: string;
  capacity: number;
  website: string;
  status: "pending" | "active" | "suspended";
  photos: { id: number; image: string; position: number }[];
};

export type TournamentStatus = "draft" | "published" | "ongoing" | "finished" | "cancelled";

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
  format: "auto" | "round_robin" | "swiss";
  swiss_rounds: number;
  status: TournamentStatus;
  venue_approved: boolean;
};

export type Game = {
  id: number;
  board: number;
  white: number;
  white_name: string;
  black: number | null;
  black_name: string | null;
  result: "" | "1-0" | "0-1" | "1/2-1/2" | "bye";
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

export const ROLE_LABELS: Record<Role, string> = {
  player: "Joueur",
  organizer: "Organisateur",
  venue_owner: "Bar partenaire",
  coach: "Formateur",
  admin: "Administrateur",
};

export type VenuePin = {
  slug: string;
  name: string;
  city: string;
  address: string;
  latitude: number;
  longitude: number;
  upcoming_tournaments: number;
};
