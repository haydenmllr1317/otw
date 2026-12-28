import { redirect } from "next/navigation";
import Header from "../../components/header";
import PaperForm from "../../components/paper-form";
import { viewer } from "../../lib/backend";
import { maxPdfBytes } from "../../lib/pdf";
export default async function Submit() {
  const actor = await viewer();
  if (!actor) redirect("/sign-in");
  if (actor.profile?.status === "invited") redirect("/onboarding");
  return (
    <main>
      <Header actor={actor} />
      <h2>Submit a paper</h2>
      {actor.verified && actor.profile?.status === "active" ? (
        <PaperForm maxBytes={maxPdfBytes()} />
      ) : (
        <p>Your account does not have posting access.</p>
      )}
    </main>
  );
}
