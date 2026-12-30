import Link from "next/link";
import AtomicEmblem from "./atomic-emblem";
import type { Profile } from "../lib/types";
export default function Header({
  home = false,
  discipline,
}: {
  actor: { profile: Profile | null } | null;
  home?: boolean;
  discipline?: string | null;
}) {
  return (
    <header className="site-header">
      <h1 className="masthead">
        <Link
          href="/"
          aria-label="Paper of the Week"
          aria-current={home ? "page" : undefined}
        >
          <AtomicEmblem discipline={discipline} />
          <span aria-hidden="true">OTW</span>
        </Link>
      </h1>
      <nav aria-label="Main navigation">
        <Link href="/submit">Submit</Link>
      </nav>
    </header>
  );
}
