import type { ReferralSummary } from './types';

/** Message de la feuille de partage : le code et le lien d'inscription du parrain. */
export function shareMessage(referral: Pick<ReferralSummary, 'code' | 'link'>): string {
  return `Viens jouer aux échecs avec moi sur ChessBar ! Inscris-toi avec mon code ${referral.code} : ${referral.link}`;
}
