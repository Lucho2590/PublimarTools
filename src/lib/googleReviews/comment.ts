// Google a veces agrega la traducción automática al texto de la reseña:
//   "Very good\n\n(Translated by Google)\nMuy bueno"
//   "(Traducido por Google) Muy bueno\n\n(Original)\nVery good"
// Nos quedamos con lo que escribió la persona (el original).

const TRANSLATED = /\((?:Translated by Google|Traducido por Google)\)/i;
const ORIGINAL = /\(Original\)/i;

export function originalComment(raw: string | undefined | null): string {
  const text = (raw ?? "").trim();
  if (!text) return "";
  const orig = text.search(ORIGINAL);
  if (orig >= 0) return text.slice(orig).replace(ORIGINAL, "").trim();
  const tr = text.search(TRANSLATED);
  if (tr > 0) return text.slice(0, tr).trim();
  if (tr === 0) return text.replace(TRANSLATED, "").trim();
  return text;
}

const STARS: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };

export function starRatingToNumber(v: string | undefined): number {
  return (v && STARS[v]) || 0;
}

/** Las que la web muestra de entrada: buenas y con texto. */
export function defaultShowOnWeb(rating: number, comment: string): boolean {
  return rating >= 4 && comment.trim().length > 0;
}
