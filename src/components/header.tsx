import Link from "next/link";
import AtomicEmblem from "./atomic-emblem";
import type { Profile } from "../lib/types";
export default function Header({
  home = false,
}: {
  actor: { profile: Profile | null } | null;
  home?: boolean;
}) {
  return (
    <header className="site-header">
      <h1 className="masthead">
        <Link
          href="/"
          aria-label="Paper of the Week"
          aria-current={home ? "page" : undefined}
        >
          <AtomicEmblem />
          <span aria-hidden="true">OTW</span>
        </Link>
      </h1>
      <nav aria-label="Main navigation">
        <Link href="/submit">Submit</Link>
      </nav>
    </header>
  );
}
