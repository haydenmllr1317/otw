import { redirect } from "next/navigation";
import Header from "../../components/header";
import ActionForm from "../../components/action-form";
import { viewer } from "../../lib/backend";
export default async function SignIn({
  searchParams,
}: {
  searchParams: Promise<{ expired?: string }>;
}) {
  const actor = await viewer();
  if (actor?.verified && actor.profile?.status === "active") redirect("/submit");
  if (actor?.verified && actor.profile?.status === "invited") redirect("/onboarding");
  const { expired } = await searchParams;
  return (
    <main>
      <Header actor={actor} />
      <h2>Sign in</h2>
      {expired && (
        <p role="alert">
          That link has expired or was already used. Request another below.
        </p>
      )}
      <p>Use the email address that received your invitation.</p>
      <ActionForm endpoint="/api/auth/sign-in" label="Send sign-in link">
        <label htmlFor="email">Email</label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          maxLength={320}
        />
      </ActionForm>
    </main>
  );
}
