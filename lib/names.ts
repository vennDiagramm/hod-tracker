/**
 * Normalizes a name for matching:
 * - removes accents ("Érebus" → "erebus")
 * - lowercase, letters and numbers only ("Champi-de-HoD" → "champidehod")
 * \p{L} / \p{N} keep letters and digits from any language (ゼ, Сержант, ...).
 */
export const normalize = (s: string) =>
  s
    .normalize("NFKD")          // split "É" into "E" + accent mark
    .replace(/\p{M}/gu, "")     // drop the accent marks
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");