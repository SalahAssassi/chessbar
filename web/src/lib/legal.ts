/**
 * Identité de l'éditeur du site, fournie par la configuration (jamais inventée).
 * À renseigner avant la mise en ligne (voir backend/DECISIONS.md, D31).
 */
export const LEGAL = {
  company: process.env.NEXT_PUBLIC_LEGAL_COMPANY ?? "",
  address: process.env.NEXT_PUBLIC_LEGAL_ADDRESS ?? "",
  siret: process.env.NEXT_PUBLIC_LEGAL_SIRET ?? "",
  director: process.env.NEXT_PUBLIC_LEGAL_DIRECTOR ?? "",
  email: process.env.NEXT_PUBLIC_LEGAL_EMAIL ?? "",
  host: process.env.NEXT_PUBLIC_LEGAL_HOST ?? "",
  /** Médiateur de la consommation (obligatoire pour la vente aux particuliers). */
  mediator: process.env.NEXT_PUBLIC_LEGAL_MEDIATOR ?? "",
};

export const MISSING = "à renseigner par l'éditeur";
