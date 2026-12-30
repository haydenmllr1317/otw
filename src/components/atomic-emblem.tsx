"use client";
import { useEffect, useRef } from "react";
import { SEQUENCE, positionsAt } from "../lib/atoms/sequence";
import {
  RADIUS,
  SIZE,
  configurationForDiscipline,
} from "../lib/atoms/configurations";
export default function AtomicEmblem({
  discipline,
}: {
  discipline?: string | null;
}) {
  const selected = configurationForDiscipline(discipline);
  const initial = selected?.points ?? SEQUENCE.initial;
  const svg = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const element = svg.current!,
      circles = element.querySelectorAll("circle");
    if (selected) {
      selected.points.forEach((p, i) => {
        circles[i].setAttribute("cx", String(p.x));
        circles[i].setAttribute("cy", String(p.y));
      });
      return;
    }
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    let frame: number | null = null,
      last: number | null = null,
      elapsed = 0,
      visible = false;
    const render = (seconds: number) =>
      positionsAt(seconds).forEach((p, i) => {
        circles[i].setAttribute("cx", String(p.x));
        circles[i].setAttribute("cy", String(p.y));
      });
    const tick = (now: number) => {
      if (last !== null) elapsed += (now - last) / 1000;
      last = now;
      render(elapsed);
      frame = requestAnimationFrame(tick);
    };
    const sync = () => {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      last = null;
      if (preference.matches) {
        elapsed = 0;
        render(0);
      } else if (visible && !document.hidden)
        frame = requestAnimationFrame(tick);
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    observer.observe(element);
    preference.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    sync();
    return () => {
      if (frame !== null) cancelAnimationFrame(frame);
      observer.disconnect();
      preference.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [selected]);
  return (
    <svg
      ref={svg}
      className="atomic-emblem"
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      width={SIZE}
      height={SIZE}
      aria-hidden="true"
      focusable="false"
    >
      {initial.map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r={RADIUS} fill="currentColor" />
      ))}
    </svg>
  );
}
