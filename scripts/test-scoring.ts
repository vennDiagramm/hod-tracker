// From lib
import { tierOf, gradeOf, GRADE_EMOJI } from "../lib/scoring";

// sample to test
const samples = [0, 549_999, 550_000, 2_500_000, 7_190_000];

// Run the scoring tests and print the results.
for (const score of samples) {
  const tier = tierOf(score);
  const { grade, points } = gradeOf(tier);
  console.log(`${score.toLocaleString()} → T${tier} ${GRADE_EMOJI[grade]} ${grade} (${points} pts)`);
}