import type { Point, Configuration } from "./types.ts";
export const SIZE = 128;
export const RADIUS = 1.25;
export const MIN_SEPARATION = 3.2;
function quantum(): Point[] {
  const points: Point[] = [];
  // A shared atom represents each geometric intersection; avoid doubled dots.
  const add = (x: number, y: number) => {
    if (points.every((p) => Math.hypot(x - p.x, y - p.y) >= 6 - 1e-8))
      points.push({ x, y });
  };
  for (let i = 0; i < 32; i++) {
    const t = (i * Math.PI) / 16;
    add(64 + 40 * Math.cos(t), 64 + 40 * Math.sin(t));
  }
  // Prioritize a straight, uninterrupted state vector before merging crossings.
  for (let i = 0; i < 5; i++) add(64 + i * 5.5, 64 - i * 6.2);
  for (let i = 0; i < 40; i++) {
    const t = (i * Math.PI) / 20;
    add(64 + 40 * Math.cos(t), 64 + 14 * Math.sin(t));
  }
  for (let y = 8; y <= 120; y += 8) add(64, y);
  // Quantize trigonometric coordinates so Node and browsers serialize exactly
  // the same SVG attributes during hydration (Math.sin/cos may differ by ULPs).
  return points.map((p) => ({
    x: Number(p.x.toFixed(6)),
    y: Number(p.y.toFixed(6)),
  }));
}
function banking(): Point[] {
  const points: Point[] = [];
  const add = (x: number, y: number) => {
    if (!points.some((p) => Math.hypot(x - p.x, y - p.y) < 1e-8))
      points.push({ x, y });
  };
  const line = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    intervals: number,
  ) => {
    for (let i = 0; i <= intervals; i++)
      add(x0 + ((x1 - x0) * i) / intervals, y0 + ((y1 - y0) * i) / intervals);
  };
  line(20, 44, 64, 16, 6);
  line(64, 16, 108, 44, 6);
  line(20, 44, 108, 44, 11);
  line(20, 52, 108, 52, 7);
  for (const x of [28, 52, 76, 100]) line(x, 60, x, 100, 4);
  line(16, 112, 112, 112, 10);
  // Quantize trigonometric coordinates so Node and browsers serialize exactly
  // the same SVG attributes during hydration (Math.sin/cos may differ by ULPs).
  return points.map((p) => ({
    x: Number(p.x.toFixed(6)),
    y: Number(p.y.toFixed(6)),
  }));
}
export const CONFIGURATIONS: readonly Configuration[] = [
  { id: "quantum", label: "Bloch sphere", points: quantum() },
  { id: "banking", label: "Classical bank", points: banking() },
];

// Topic aliases select a fixed emblem; an unfiltered feed uses the full tour.
export function configurationForDiscipline(
  discipline?: string | null,
): Configuration | null {
  const topic = discipline?.trim().toLowerCase() ?? "";
  const id = /^quantum\b/.test(topic)
    ? "quantum"
    : /^(bank(?:ing)?|finance)\b/.test(topic)
      ? "banking"
      : null;
  return (
    CONFIGURATIONS.find((configuration) => configuration.id === id) ?? null
  );
}
