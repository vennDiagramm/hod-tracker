/**
 * Fuzzy roster matching: ranks members by how well they match what was typed.
 * Checks both full names and saved nicknames.
 */
import { normalize } from "./names";
import type { Member } from "./roster";

export type Candidate = {
  member: Member;
  score: number; // 100 = exact, higher = better
  via: string;   // which name/nickname matched
};

/** Edit distance: how many single-letter changes turn a into b. */
function levenshtein(a: string, b: string): number {
  const dp = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = dp[j];
      dp[j] = Math.min(
        dp[j] + 1,                                   // deletion
        dp[j - 1] + 1,                               // insertion
        prev + (a[i - 1] === b[j - 1] ? 0 : 1),      // substitution
      );
      prev = temp;
    }
  }
  return dp[b.length];
}

/** Length of the shared beginning: "smoldy" vs "smoldersmd" → 5. */
function commonPrefix(a: string, b: string): number {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
}

/** Scores one typed query against one normalized name/nickname. 0 = no match. */
function scoreKey(query: string, key: string): number {
  if (query === key) return 100;
  if (query.length >= 2 && key.startsWith(query)) return 90;
  if (query.length >= 3 && key.includes(query)) return 80;

  const prefix = commonPrefix(query, key);
  if (prefix >= 4) return Math.min(79, 60 + prefix);

  const similarity = 1 - levenshtein(query, key) / Math.max(query.length, key.length);
  return similarity >= 0.7 ? Math.round(similarity * 70) : 0;
}

/** Returns the best matching members, best first (ties alphabetical). */
export function rankCandidates(input: string, members: Member[], limit = 3): Candidate[] {
  const query = normalize(input);
  if (!query) return [];

  const results: Candidate[] = [];
  for (const member of members) {
    let best = scoreKey(query, member.key);
    let via = member.name;
    for (const nick of member.nicknames) {
      const s = scoreKey(query, nick);
      if (s > best) { best = s; via = nick; }
    }
    if (best > 0) results.push({ member, score: best, via });
  }

  return results
    .sort((a, b) => b.score - a.score || a.member.name.localeCompare(b.member.name))
    .slice(0, limit);
}