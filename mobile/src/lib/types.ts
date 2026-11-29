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
