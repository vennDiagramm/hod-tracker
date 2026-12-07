/**
 * Turns amounts typed by leaders or read off screenshots into whole numbers.
 *   "550M" / "550m+" / "0.55B" / "550,000,000" / "550 000 000" → 550000000
 *   "40.6B" → 40600000000 · "1.2k" → 1200 · "14,894,975" → 14894975
 * Returns null when the text isn't a number.
 * Pure function (no database), safe to use in the browser too.
 */
const UNITS: Record<string, number> = {
  k: 1e3,
  m: 1e6,
  b: 1e9,
  t: 1e12,
};

export function parseAmount(input: unknown): number | null {
  if (typeof input === "number") return Number.isFinite(input) && input >= 0 ? Math.round(input) : null;
  if (typeof input !== "string") return null;

  const s = input
    .trim()
    .toLowerCase()
    .replace(/[+~≈]/g, "")          // "550M+" → "550m"
    .replace(/[\s '_]/g, "");  // "550 000 000" → "550000000"
  if (!s) return null;

  const match = s.match(/^(\d+(?:[.,]\d+)*)([kmbt])?$/);
  if (!match) return null;
  const [, digits, unit] = match;

  if (unit) {
    // With a unit, "," or "." is a decimal point ("40,6B" in some locales = 40.6B).
    // Only the last separator can be a decimal point.
    const last = Math.max(digits.lastIndexOf("."), digits.lastIndexOf(","));
    const whole = last === -1 ? digits : digits.slice(0, last).replace(/[.,]/g, "");
    const frac = last === -1 ? "" : digits.slice(last + 1);
    const value = Number(`${whole}.${frac || "0"}`) * UNITS[unit];
    return Number.isFinite(value) ? Math.round(value) : null;
  }

  // No unit: separators are thousands separators ("14,894,975").
  // Exception: a single "." or "," followed by 1–2 digits is a decimal ("12.5"); round it.
  if (/^\d+[.,]\d{1,2}$/.test(digits)) return Math.round(Number(digits.replace(",", ".")));
  const value = Number(digits.replace(/[.,]/g, ""));
  return Number.isFinite(value) ? value : null;
}

/** 550000000 → "550,000,000" */
export const formatAmount = (n: number) => n.toLocaleString("en-US");

/** 40600000000 → "40.6B", 550000000 → "550M" (short, for labels). */
export function shortAmount(n: number): string {
  const units: [number, string][] = [[1e12, "T"], [1e9, "B"], [1e6, "M"], [1e3, "K"]];
  for (const [size, label] of units) {
    if (n >= size) return `${Number((n / size).toFixed(2))}${label}`;
  }
  return String(n);
}
