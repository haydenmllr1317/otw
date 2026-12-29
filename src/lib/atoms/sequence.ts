import {
  CONFIGURATIONS,
  MIN_SEPARATION,
  RADIUS,
  SIZE,
} from "./configurations.ts";
import { assignSites } from "./assignment.ts";
import {
  parallelBatches,
  pathClearance,
  reverseMoves,
  type Move,
} from "./trajectories.ts";
import type { Configuration, Point } from "./types.ts";
export const HOLD_SECONDS = 3.5;
export const MOVE_SECONDS = 2;
export type Segment = Move & {
  start: number;
  end: number;
  kind: "hold" | "move";
};
export function createSequence(configurations: readonly Configuration[]) {
  if (configurations.length < 2)
    throw new Error("At least two configurations are required");
  const initial = configurations[0].points;
  const segments: Segment[] = [];
  const transitions: Move[][] = [];
  let positions = initial,
    time = 0;
  const hold = () => {
    segments.push({
      from: positions,
      to: positions,
      moving: [],
      start: time,
      end: time + HOLD_SECONDS,
      kind: "hold",
    });
    time += HOLD_SECONDS;
  };
  const move = (moves: Move[]) => {
    const lengths = moves.map((m) =>
      Math.max(
        ...m.from.map((p, i) => Math.hypot(p.x - m.to[i].x, p.y - m.to[i].y)),
      ),
    );
    const total = lengths.reduce((a, b) => a + b, 0);
    if (!total) throw new Error("Configurations must differ");
    moves.forEach((m, i) => {
      const end = time + (MOVE_SECONDS * lengths[i]) / total;
      segments.push({ ...m, start: time, end, kind: "move" });
      positions = m.to;
      time = end;
    });
  };
  for (const configuration of configurations.slice(1)) {
    hold();
    const assignment = assignSites(positions, configuration.points);
    const destination = assignment.map((i) => configuration.points[i]);
    const moves = parallelBatches(positions, destination, MIN_SEPARATION);
    transitions.push(moves);
    move(moves);
  }
  // Reverse the validated routes to close the identity-preserving loop. Adding
  // shapes extends this forward/back tour without changing renderer or planner.
  for (const transition of [...transitions].reverse()) {
    hold();
    move(reverseMoves(transition));
  }
  for (const segment of segments) {
    if (pathClearance(segment.from, segment.to) < MIN_SEPARATION - 1e-8)
      throw new Error("Unsafe atomic emblem trajectory");
    for (const p of [...segment.from, ...segment.to])
      if (
        p.x < RADIUS ||
        p.x > SIZE - RADIUS ||
        p.y < RADIUS ||
        p.y > SIZE - RADIUS
      )
        throw new Error("Atomic emblem leaves its viewport");
  }
  return { initial, segments, duration: time };
}
export const SEQUENCE = createSequence(CONFIGURATIONS);
export function positionsAt(seconds: number, sequence = SEQUENCE): Point[] {
  const t =
    ((seconds % sequence.duration) + sequence.duration) % sequence.duration;
  const segment = sequence.segments.find((s) => t < s.end)!;
  const u = (t - segment.start) / (segment.end - segment.start),
    f = u * u * (3 - 2 * u);
  return segment.from.map((p, i) => ({
    x: p.x + (segment.to[i].x - p.x) * f,
    y: p.y + (segment.to[i].y - p.y) * f,
  }));
}
