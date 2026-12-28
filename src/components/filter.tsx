"use client";
import type { Contributor } from "../lib/types";
export default function Filter({
  contributors,
  value,
}: {
  contributors: Contributor[];
  value: string | null;
}) {
  return (
    <select
      aria-label="Filter by contributor and discipline"
      value={value ?? ""}
      onChange={(e) => {
        window.location.href = e.target.value
          ? `/?contributor=${encodeURIComponent(e.target.value)}`
          : "/";
      }}
    >
      <option value="">All disciplines</option>
      {contributors.map((p) => (
        <option key={p.id} value={p.id}>
          {p.username} - {p.discipline}
        </option>
      ))}
    </select>
  );
}
