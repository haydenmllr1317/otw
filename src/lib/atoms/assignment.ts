import type { Point } from "./types.ts";

// Deterministic minimum-squared-distance matching (Hungarian algorithm).
// Output[i] is the destination assigned to source i; identities never change.
export function assignSites(
  sources: readonly Point[],
  destinations: readonly Point[],
): number[] {
  if (sources.length !== destinations.length)
    throw new Error("Assignment requires equal atom/site counts");
  if (
    [...sources, ...destinations].some(
      (p) => !Number.isFinite(p.x) || !Number.isFinite(p.y),
    )
  ) {
    throw new Error("Assignment requires finite coordinates");
  }
  const n = sources.length;
  const u = Array<number>(n + 1).fill(0);
  const v = Array<number>(n + 1).fill(0);
  const matched = Array<number>(n + 1).fill(0);
  const previous = Array<number>(n + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    matched[0] = i;
    let column = 0;
    const best = Array<number>(n + 1).fill(Infinity);
    const used = Array<boolean>(n + 1).fill(false);
    do {
      used[column] = true;
      const row = matched[column];
      let delta = Infinity;
      let next = 0;
      for (let j = 1; j <= n; j++) {
        if (used[j]) continue;
        const a = sources[row - 1],
          b = destinations[j - 1];
        const cost = (a.x - b.x) ** 2 + (a.y - b.y) ** 2 - u[row] - v[j];
        if (cost < best[j]) {
          best[j] = cost;
          previous[j] = column;
        }
        if (best[j] < delta) {
          delta = best[j];
          next = j;
        }
      }
      for (let j = 0; j <= n; j++) {
        if (used[j]) {
          u[matched[j]] += delta;
          v[j] -= delta;
        } else best[j] -= delta;
      }
      column = next;
    } while (matched[column] !== 0);
    do {
      const next = previous[column];
      matched[column] = matched[next];
      column = next;
    } while (column !== 0);
  }
  const assignment = Array<number>(n);
  for (let j = 1; j <= n; j++) assignment[matched[j] - 1] = j - 1;
  return assignment;
}
