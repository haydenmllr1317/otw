import Link from "next/link";
import ActionForm from "./action-form";
import type { Profile } from "../lib/types";
export default function Header({
  actor,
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
        <a href="/submit">Submit</a>
        {actor ? (
          <ActionForm endpoint="/api/auth/sign-out" label="Sign out" inline />
        ) : (
          <a href="/sign-in">Sign in</a>
        )}
        {actor?.profile?.role === "admin" &&
          actor.profile.status === "active" && <a href="/admin">Admin</a>}
      </nav>
    </header>
  );
}
