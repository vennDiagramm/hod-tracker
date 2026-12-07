/**
 * Fonts for the leaderboard picture. Names use many scripts (venゼ囗, Сержант1973,
 * fancy 𝔍𝔰𝔥𝔱𝔞𝔯 letters), so several Noto fonts are loaded, each cut down by Google
 * Fonts to only the characters on this picture (small and fast).
 * A font that fails to load is skipped; the picture still renders with the rest.
 * Server only.
 */
type Font = { name: string; data: ArrayBuffer; weight: 400 | 700; style: "normal" };

// Order matters: a character is drawn with the first font that has it.
// "needed" says which characters make a font worth loading: every font loaded costs
// drawing time, so a page with only plain names loads just Noto Sans.
const FAMILIES: { family: string; weights: (400 | 700)[]; needed: RegExp }[] = [
  { family: "Noto Sans", weights: [400, 700], needed: /./u },                                     // Latin, Cyrillic, Greek
  { family: "Noto Sans JP", weights: [400], needed: /[\u3000-\u30ff\u3400-\u9fff\uff00-\uffef]/u }, // Japanese
  { family: "Noto Sans KR", weights: [400], needed: /[\u1100-\u11ff\u3130-\u318f\uac00-\ud7af]/u },  // Korean
  { family: "Noto Sans SC", weights: [400], needed: /[\u3400-\u9fff]/u },                         // Chinese
  { family: "Noto Sans Math", weights: [400], needed: /[\u{1d400}-\u{1d7ff}\u2100-\u214f]/u },   // 𝔍𝔰𝔥𝔱𝔞𝔯, 𝓐, 𝐁 style letters
  { family: "Noto Sans Symbols", weights: [400], needed: /[\u2190-\u23ff\u2460-\u27bf]/u },
  { family: "Noto Sans Symbols 2", weights: [400], needed: /[\u2b00-\u2bff\u{1f000}-\u{1faff}]/u },
];

const cache = new Map<string, Promise<ArrayBuffer | null>>();

async function fetchFont(family: string, weight: number, text: string): Promise<ArrayBuffer | null> {
  const url = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family)}:wght@${weight}&text=${encodeURIComponent(text)}`;
  try {
    const css = await (await fetch(url)).text();
    const src = css.match(/src: url\((.+?)\) format\('(opentype|truetype)'\)/);
    if (!src) return null;
    const res = await fetch(src[1]);
    return res.ok ? await res.arrayBuffer() : null;
  } catch {
    return null;
  }
}

export async function boardFonts(text: string): Promise<Font[]> {
  const chars = [...new Set(text)].sort().join("");
  if (cache.size > 200) cache.clear(); // keep memory small on a long-lived server
  const jobs = FAMILIES.filter((f) => f.needed.test(chars)).flatMap(({ family, weights }) =>
    weights.map(async (weight) => {
      const key = `${family}|${weight}|${chars}`;
      if (!cache.has(key)) cache.set(key, fetchFont(family, weight, chars));
      const data = await cache.get(key)!;
      return data ? { name: family, data, weight, style: "normal" as const } : null;
    }));
  return (await Promise.all(jobs)).filter((f): f is Font => f !== null);
}
