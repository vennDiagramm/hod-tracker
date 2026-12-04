/*
T1: 38,000
T2: 145,000
T3: 550,000
T4: 650,000
T5: 1,020,000
T6: 2,280,000
T7: 2,630,000
T8: 3,620,000
T9: 7,190,000

A = T1-T9 = 15 points
B = T6-T8 = 10 points
C = T3-T5 = 5 points
X = T0-T2 = 0 points
*/

// The minimum score for each tier, T1 to T9.
export const TIERS = [
  38_000, 145_000, 550_000, 650_000, 1_020_000,
  2_280_000, 2_630_000, 3_620_000, 7_190_000,
] as const;

export type Grade = "A" | "B" | "C" | "X";

export const GRADE_EMOJI: Record<Grade, string> = {
  A: "🟩",
  B: "🟨",
  C: "🟧",
  X: "🟥",
};

// How many tiers did this score reach? 0 = below T1, 9 = T9.
export function tierOf(score: number): number {
  return TIERS.filter((min) => score >= min).length;
}

// Turn a tier into a grade and points.
export function gradeOf(tier: number): { grade: Grade; points: number } {
  if (tier >= 9) return { grade: "A", points: 15 };
  if (tier >= 6) return { grade: "B", points: 10 };
  if (tier >= 3) return { grade: "C", points: 5 };
  return { grade: "X", points: 0 };
}

/** Lowest tier for each grade, used when only a grade/points is logged. */
export const GRADE_MIN_TIER: Record<Grade, number> = { A: 9, B: 6, C: 3, X: 0 };

/** Points → grade. */
export const POINTS_GRADE: Record<number, Grade> = { 15: "A", 10: "B", 5: "C", 0: "X" };