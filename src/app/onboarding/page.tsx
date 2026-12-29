import { redirect } from "next/navigation";
import Header from "../../components/header";
import ActionForm from "../../components/action-form";
import { viewer } from "../../lib/backend";
export default async function Onboarding() {
  const actor = await viewer();
  if (!actor) redirect("/sign-in");
  if (actor.profile?.status === "active") redirect("/submit");
  return (
    <main>
      <Header actor={actor} />
      <h2>Join Paper of the Week</h2>
      {!actor.verified || actor.profile?.status !== "invited" ? (
        <p>An active, verified invitation is required to contribute.</p>
      ) : (
        <ActionForm endpoint="/api/onboarding" label="Continue">
          <label htmlFor="username">Username</label>
          <input
            id="username"
            name="username"
            required
            maxLength={32}
            pattern="[A-Za-z0-9_\-]+"
            autoComplete="username"
            aria-describedby="username-help"
          />
          <p id="username-help" className="field-help">
            Letters, numbers, underscores, or hyphens, without spaces.
            Capitalization does not create a different username.
          </p>
          <label htmlFor="discipline">Discipline</label>
          <input id="discipline" name="discipline" required maxLength={80} />
        </ActionForm>
      )}
    </main>
  );
}
