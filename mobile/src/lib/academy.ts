/** Académie : types et règles d'affichage partagés avec le site (web/src/app/academie). */

export type CourseLevel = 'beginner' | 'intermediate' | 'advanced';

export const LEVEL_LABELS: Record<CourseLevel, string> = {
  beginner: 'Débutant',
  intermediate: 'Intermédiaire',
  advanced: 'Avancé',
};

/** Sections d'apprentissage du catalogue, dans l'ordre de progression. */
export const LEVEL_ORDER: CourseLevel[] = ['beginner', 'intermediate', 'advanced'];

export const LEVEL_INTROS: Record<CourseLevel, string> = {
  beginner: 'Les règles, les ouvertures de base et les premiers réflexes tactiques.',
  intermediate: 'Plans de milieu de partie, finales essentielles et calcul.',
  advanced: "Préparation d'ouvertures, finales techniques et stratégie profonde.",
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
  /** Lecteur Cloudflare Stream signé et temporaire (…/{jeton}/iframe). */
  video_url: string | null;
  /** Lien présigné et temporaire vers le PDF. */
  pdf_url: string | null;
};

export type LevelSection = {
  level: CourseLevel;
  title: string;
  intro: string;
  data: CourseSummary[];
};

/** Catalogue regroupé par niveau (sections vides omises), comme sur le site. */
export function groupByLevel(courses: CourseSummary[]): LevelSection[] {
  return LEVEL_ORDER.map((level) => ({
    level,
    title: LEVEL_LABELS[level],
    intro: LEVEL_INTROS[level],
    data: courses.filter((c) => c.level === level),
  })).filter((section) => section.data.length > 0);
}

/** Une leçon est ouverte si l'on a accès au cours, ou si c'est un aperçu gratuit. */
export function lessonIsOpen(course: Pick<CourseDetail, 'has_access'>, lesson: LessonOutline) {
  return course.has_access || lesson.is_preview;
}

/**
 * Flux HLS lisible par le lecteur natif, à partir du lecteur Cloudflare Stream signé :
 * même jeton, « /iframe » remplacé par « /manifest/video.m3u8 ». null si l'adresse ne
 * suit pas ce format (l'app propose alors d'ouvrir la vidéo dans le navigateur).
 */
export function hlsFromIframe(url: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || !parsed.hostname.endsWith('.cloudflarestream.com')) {
      return null;
    }
    if (!/^\/[^/]+\/iframe\/?$/.test(parsed.pathname)) return null;
    parsed.pathname = parsed.pathname.replace(/\/iframe\/?$/, '/manifest/video.m3u8');
    parsed.search = '';
    return parsed.toString();
  } catch {
    return null;
  }
}
