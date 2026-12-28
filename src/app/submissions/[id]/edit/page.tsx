import { notFound, redirect } from "next/navigation";
import Header from "../../../../components/header";
import PaperForm from "../../../../components/paper-form";
import ActionForm from "../../../../components/action-form";
import { notesUrl, userBackend, viewer } from "../../../../lib/backend";
import { maxPdfBytes } from "../../../../lib/pdf";
import { UUID } from "../../../../lib/validation";
import type { Submission } from "../../../../lib/types";
export default async function Edit({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const actor = await viewer();
  if (!actor) redirect("/sign-in");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const client = await userBackend();
  const { data, error } = await client
    .from("submissions")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (
    error ||
    !data ||
    data.contributor_id !== actor.id ||
    actor.profile?.status !== "active" ||
    !actor.verified
  )
    notFound();
  const paper = data as Submission;
  return (
    <main>
      <Header actor={actor} />
      <h2>Edit paper</h2>
      <PaperForm
        existing={paper}
        maxBytes={maxPdfBytes()}
        notes={paper.pdf_path ? notesUrl(paper.pdf_path) : undefined}
      />
      <hr />
      <ActionForm
        endpoint={`/api/submissions/${id}`}
        method="DELETE"
        label="Delete this submission"
        confirm="Delete this submission and its notes?"
      />
    </main>
  );
}
