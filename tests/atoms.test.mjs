import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CONFIGURATIONS,
  configurationForDiscipline,
  RADIUS,
  MIN_SEPARATION,
  SIZE,
} from "../src/lib/atoms/configurations.ts";
import {
  SEQUENCE,
  positionsAt,
  createSequence,
} from "../src/lib/atoms/sequence.ts";
import { pairClearance, pathClearance } from "../src/lib/atoms/trajectories.ts";
import { assignSites } from "../src/lib/atoms/assignment.ts";
test("continuous clearance catches collisions between frames, including stationary obstacles", () => {
  assert.equal(
    pairClearance(
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 5, y: 0 },
      { x: 5, y: 0 },
    ),
    0,
  );
  assert.equal(
    pairClearance(
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 5, y: 2 },
      { x: 5, y: 2 },
    ),
    2,
  );
  assert.equal(
    pairClearance(
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 0 },
      { x: 0, y: 0 },
    ),
    0,
  );
});
test("assignment conserves identities and rejects unequal counts", () => {
  const assignment = assignSites(
    CONFIGURATIONS[0].points,
    CONFIGURATIONS[1].points,
  );
  assert.equal(new Set(assignment).size, 62);
  assert.throws(() => assignSites([{ x: 0, y: 0 }], []));
});
test("parallel transitions have analytically verified full-path clearance", () => {
  assert.deepEqual(
    CONFIGURATIONS.map((c) => c.points.length),
    [62, 62],
  );
  assert.equal(SEQUENCE.duration, 11);
  assert.deepEqual(
    SEQUENCE.segments.map((s) => [s.kind, s.end - s.start]),
    [
      ["hold", 3.5],
      ["move", 2],
      ["hold", 3.5],
      ["move", 2],
    ],
  );
  for (const s of SEQUENCE.segments) {
    assert.ok(pathClearance(s.from, s.to) >= MIN_SEPARATION);
    if (s.kind === "move") assert.equal(s.moving.length, 61); // One site is shared by both shapes.
    for (const p of [...s.from, ...s.to])
      assert.ok(
        p.x >= RADIUS &&
          p.y >= RADIUS &&
          p.x <= SIZE - RADIUS &&
          p.y <= SIZE - RADIUS,
      );
  }
  assert.deepEqual(SEQUENCE.segments.at(-1).to, SEQUENCE.initial);
  assert.deepEqual(positionsAt(0), positionsAt(11));
  assert.deepEqual(positionsAt(1), positionsAt(3));
  assert.deepEqual(positionsAt(6), positionsAt(8));
});
test("independent dense playback check preserves count, bounds, continuity, and separation", () => {
  let previous = positionsAt(0);
  for (let frame = 1; frame <= 2200; frame++) {
    const current = positionsAt(frame / 200);
    assert.equal(current.length, 62);
    current.forEach((p, i) => {
      assert.ok(Number.isFinite(p.x + p.y));
      assert.ok(Math.hypot(p.x - previous[i].x, p.y - previous[i].y) < 1);
    });
    for (let i = 0; i < current.length; i++)
      for (let j = i + 1; j < current.length; j++)
        assert.ok(
          Math.hypot(
            current[i].x - current[j].x,
            current[i].y - current[j].y,
          ) >=
            MIN_SEPARATION - 1e-8,
        );
    previous = current;
  }
});
test("additional configurations reuse planning and rendering with a closed identity-preserving tour", () => {
  const extra = {
    id: "test",
    label: "test",
    points: CONFIGURATIONS[1].points.map((p) => ({ x: p.x + 2, y: p.y })),
  };
  const sequence = createSequence([...CONFIGURATIONS, extra]);
  assert.equal(sequence.duration, 22);
  assert.deepEqual(sequence.segments.at(-1).to, sequence.initial);
  assert.deepEqual(positionsAt(0, sequence), positionsAt(22, sequence));
});

test("configuration coordinates use stable precision for server/browser hydration", () => {
  for (const c of CONFIGURATIONS)
    for (const p of c.points) {
      assert.equal(p.x, Number(p.x.toFixed(6)));
      assert.equal(p.y, Number(p.y.toFixed(6)));
    }
});

test("filtered topics select their fixed emblem while All Topics retains the tour", () => {
  for (const topic of [
    "Quantum",
    " quantum physics ",
    "QUANTUM INFORMATION",
    "quantum-science",
  ])
    assert.equal(configurationForDiscipline(topic)?.id, "quantum");
  for (const topic of ["Banking", "bank", "Finance"])
    assert.equal(configurationForDiscipline(topic)?.id, "banking");
  for (const topic of [null, undefined, "", "Mathematics"])
    assert.equal(configurationForDiscipline(topic), null);
});
