import type { Point } from "./types.ts";

export type Move = {
  from: readonly Point[];
  to: readonly Point[];
  moving: number[];
};
const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y;

// Exact minimum for common monotone interpolation f in [0,1], not frame samples.
export function pairClearance(
  a0: Point,
  a1: Point,
  b0: Point,
  b1: Point,
): number {
  const x = a0.x - b0.x,
    y = a0.y - b0.y;
  const dx = a1.x - b1.x - x,
    dy = a1.y - b1.y - y;
  const length2 = dx * dx + dy * dy;
  const f = length2
    ? Math.max(0, Math.min(1, -(x * dx + y * dy) / length2))
    : 0;
  return Math.hypot(x + f * dx, y + f * dy);
}

export function pathClearance(
  from: readonly Point[],
  to: readonly Point[],
): number {
  if (from.length !== to.length) throw new Error("Motion changes atom count");
  let minimum = Infinity;
  for (let a = 0; a < from.length; a++) {
    for (let b = a + 1; b < from.length; b++) {
      minimum = Math.min(
        minimum,
        pairClearance(from[a], to[a], from[b], to[b]),
      );
    }
  }
  return minimum;
}

// Prefer a single parallel batch. If necessary, greedily group compatible moves;
// every candidate is checked against ALL atoms, including stationary obstacles.
export function parallelBatches(
  from: readonly Point[],
  to: readonly Point[],
  separation: number,
): Move[] {
  if (from.length !== to.length) throw new Error("Motion changes atom count");
  if (!Number.isFinite(separation) || separation <= 0)
    throw new Error("Expected positive finite separation");
  if (
    [...from, ...to].some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))
  ) {
    throw new Error("Motion requires finite coordinates");
  }
  const moves: Move[] = [];
  let current = [...from];
  const pending = new Set(from.flatMap((p, i) => (same(p, to[i]) ? [] : [i])));
  while (pending.size) {
    let next = [...current];
    for (const i of pending) next[i] = to[i];
    let batch = [...pending];
    if (pathClearance(current, next) < separation - 1e-8) {
      next = [...current];
      batch = [];
      for (const i of pending) {
        const candidate = [...next];
        candidate[i] = to[i];
        if (pathClearance(current, candidate) >= separation - 1e-8) {
          next = candidate;
          batch.push(i);
        }
      }
    }
    if (!batch.length)
      throw new Error(
        "Atom transport planning failed: no collision-free batch; add a corridor waypoint",
      );
    moves.push({ from: current, to: next, moving: batch });
    current = next;
    for (const i of batch) pending.delete(i);
  }
  if (pathClearance(current, current) < separation - 1e-8)
    throw new Error("Atom transport endpoint collision");
  return moves;
}

export const reverseMoves = (moves: readonly Move[]): Move[] =>
  [...moves]
    .reverse()
    .map((m) => ({ from: m.to, to: m.from, moving: m.moving }));
