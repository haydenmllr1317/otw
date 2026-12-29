import Link from "next/link";
import type { Profile } from "../lib/types";
export default function Header({
  home = false,
}: {
  actor: { profile: Profile | null } | null;
  home?: boolean;
}) {
  return (
    <header className="site-header">
      <h1>
        {home ? "Paper of the Week" : <Link href="/">Paper of the Week</Link>}
      </h1>
      <nav aria-label="Main navigation">
        <Link href="/submit">Submit</Link>
      </nav>
    </header>
  );
}
