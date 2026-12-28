"use client";
import Link from "next/link";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main>
      <h1>Paper of the Week</h1>
      <p>This page could not be loaded.</p>
      <button onClick={reset}>Try again</button>
      <p>
        <Link href="/">Return to the feed</Link>
      </p>
    </main>
  );
}
