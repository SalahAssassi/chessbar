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
  /** Tournois à venir (publiés ou en cours) : renseigné dans la liste des bars uniquement. */
  upcoming_tournaments?: number | null;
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
  /** Phase finale de saison : tournoi réservé aux joueurs qualifiés. */
  final: FinalInfo | null;
};

export type FinalKind = "city_championship" | "legends";

export type FinalInfo = { id: number; kind: FinalKind; kind_label: string; city: string };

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

export type QualificationReason = "city_top" | "bar_champion" | "title_holder";

export type SeasonFinalDetail = SeasonFinal & {
  qualifications: {
    player: PublicPlayer;
    reason: QualificationReason;
    reason_label: string;
    rank: number | null;
    rating: number;
    venue_name: string | null;
  }[];
};

export type MyQualification = {
  final: SeasonFinal;
  reason: QualificationReason;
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
  id: number;
  slug: string;
  name: string;
  city: string;
  address: string;
  latitude: number;
  longitude: number;
  upcoming_tournaments: number;
};

export type PaymentMethod = "free" | "card" | "ticket" | "subscription";

export type MyRegistration = {
  status: "pending_payment" | "confirmed" | "cancelled";
  payment_method: PaymentMethod;
  created_at: string;
};

export type Wallet = {
  balance: number;
  purchased_total: number;
  tickets_until_free: number;
  movements: {
    id: number;
    delta: number;
    reason: string;
    tournament_slug: string | null;
    created_at: string;
  }[];
};

export type Plan = {
  id: number;
  name: string;
  months: number;
  price_cents: number;
  monthly_price_cents: number;
  tournaments_per_month: number;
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

export type Summary = {
  games: number;
  wins: number;
  draws: number;
  losses: number;
  win_rate: number;
};

export type WeatherCategory = "sunny" | "cloudy" | "fog" | "rain" | "snow" | "storm";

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
  /** Résultats selon la météo au bar le jour du tournoi. */
  by_weather: (Summary & { category: WeatherCategory; label: string })[];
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
  reward_cents: number;
};

export type Season = { id: number; name: string; starts_on: string; ends_on: string };
export type LeaderboardRow = {
  rank: number;
  public_id: string;
  name: string;
  rating: number;
  games: number;
};
export type TicketPack = {
  id: number;
  name: string;
  tickets: number;
  price_cents: number;
  unit_price_cents: number;
};

export type VenueReport = {
  venue: string;
  month: string;
  month_label: string;
  tournaments: {
    tournament: string;
    slug: string;
    venue: string;
    starts_at: string;
    players: number;
    capacity: number;
    fill_rate: number;
    gross_cents: number;
    venue_share_cents: number;
    platform_share_cents: number;
  }[];
  tournaments_count: number;
  players: number;
  fill_rate: number;
  ticket_revenue_cents?: number;
  indirect_revenue_cents?: number;
  unit_price_cents?: number;
  invoice_amount_cents?: number;
  gross_revenue_cents?: number;
};

export type Invoice = {
  number: string;
  month: string;
  players_count: number;
  tournaments_count: number;
  unit_price_cents: number;
  amount_cents: number;
  status: "issued" | "paid" | "cancelled";
  issued_at: string;
  paid_at: string | null;
};

export type ConnectStatus = { has_account: boolean; payouts_enabled: boolean };

export const TOURNAMENT_STATUS_LABELS: Record<TournamentStatus, string> = {
  draft: "Brouillon",
  published: "Inscriptions ouvertes",
  ongoing: "En cours",
  finished: "Terminé",
  cancelled: "Annulé",
};

export type CourseLevel = "beginner" | "intermediate" | "advanced";
export const LEVEL_LABELS: Record<CourseLevel, string> = {
  beginner: "Débutant",
  intermediate: "Intermédiaire",
  advanced: "Avancé",
};

export type CourseSummary = {
  id: number;
  slug: string;
  title: string;
  summary: string;
  level: CourseLevel;
  cover: string | null;
  price_cents: number;
  coach_name: string;
  venue: { slug: string; name: string; city: string } | null;
  lessons_count: number;
};

export type LessonOutline = {
  id: number;
  title: string;
  is_preview: boolean;
  has_video: boolean;
  has_pdf: boolean;
  positions_count: number;
};

export type CourseDetail = CourseSummary & {
  description: string;
  has_access: boolean;
  sections: { id: number; title: string; position: number; lessons: LessonOutline[] }[];
};

export type FenPosition = { fen: string; comment?: string };

export type LessonContent = {
  id: number;
  course_slug: string;
  title: string;
  objectives: string;
  comments: string;
  fen_positions: FenPosition[];
  video_url: string | null;
  pdf_url: string | null;
};

export type ManagedCourse = {
  id: number;
  slug: string;
  title: string;
  summary: string;
  description: string;
  level: CourseLevel;
  cover: string | null;
  price_cents: number;
  venue_id: number | null;
  status: "draft" | "published" | "archived";
  created_at: string;
};

export type ManagedSection = { id: number; course: number; title: string; position: number };

export type ManagedLesson = {
  id: number;
  section: number;
  title: string;
  position: number;
  objectives: string;
  comments: string;
  fen_positions: FenPosition[];
  pdf: boolean;
  is_preview: boolean;
  has_video: boolean;
};

export type CoachSales = {
  total_sales: number;
  total_revenue_cents: number;
  courses: { id: number; slug: string; title: string; sales: number; revenue_cents: number }[];
};

export const COURSE_STATUS_LABELS: Record<ManagedCourse["status"], string> = {
  draft: "Brouillon",
  published: "Publié",
  archived: "Archivé",
};

export type InboxItem = {
  id: number;
  kind: string;
  title: string;
  body: string;
  url: string;
  is_read: boolean;
  created_at: string;
};
