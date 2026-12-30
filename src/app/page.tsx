import EntryActions from "../components/entry-actions";
import Header from "../components/header";
import Filter from "../components/filter";
import PaperDescription from "../components/paper-description";
import ActionForm from "../components/action-form";
import { notesUrl, publicBackend, viewer } from "../lib/backend";
import { configured } from "../lib/public-config";
import { feedQuery } from "../lib/validation";
import type { Contributor, Submission } from "../lib/types";
export const dynamic = "force-dynamic";
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const scalar = (v: string | string[] | undefined) =>
    typeof v === "string" ? v : undefined;
  const query = feedQuery(scalar(params.page), scalar(params.contributor));
  const actor = await viewer();
  let contributors: Contributor[] = [],
    papers: Submission[] = [],
    unavailable = !configured;
  if (configured) {
    const client = publicBackend();
    let request = client
      .from("submissions")
      .select(
        "id,contributor_id,title,authors,original_url,description,pdf_path,created_at,updated_at,contributor:profiles!submissions_contributor_id_fkey(username,discipline)",
      )
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(query.from, query.to);
    if (query.contributor)
      request = request.eq("contributor_id", query.contributor);
    const [profiles, result] = await Promise.all([
      client
        .from("profiles")
        .select("id,username,discipline")
        .order("username"),
      request,
    ]);
    unavailable = Boolean(profiles.error || result.error);
    for (const [resource, response] of [["profiles", profiles], ["submissions", result]] as const) {
      if (response.error) console.error("OTW feed query failed", {
        resource,
        status: response.status,
        code: response.error.code,
        message: response.error.message,
      });
    }
    contributors = profiles.data ?? [];
    papers = (result.data ?? []) as unknown as Submission[];
  }
  const hasNext = papers.length > 10;
  const entries = papers.slice(0, 10);
  const pageUrl = (page: number) =>
    `/?${new URLSearchParams({ ...(query.contributor ? { contributor: query.contributor } : {}), page: String(page) })}`;
  return (
    <main>
      <Header
        actor={actor}
        home
        discipline={
          contributors.find(
            (contributor) => contributor.id === query.contributor,
          )?.discipline
        }
      />
      <div className="filter">
        <Filter contributors={contributors} value={query.contributor} />
      </div>
      {params.saved === "1" && (
        <p role="status" className="status-note">
          Paper saved.
        </p>
      )}
      {params.removed === "1" && (
        <p role="status" className="status-note">
          Paper removed.
        </p>
      )}
      {unavailable ? (
        <p className="empty">The reading feed is not available right now.</p>
      ) : entries.length === 0 ? (
        <p className="empty">
          {query.page > 1 ? "No papers on this page." : "No papers yet."}
        </p>
      ) : (
        entries.map((paper, i) => (
          <EntryActions
            key={paper.id}
            enabled={Boolean(
              actor?.verified &&
              actor.profile?.status === "active" &&
              (paper.contributor_id === actor.id ||
                actor.profile.role === "admin"),
            )}
            actions={
              <div className="paper-controls">
                {paper.contributor_id === actor?.id && (
                  <a href={`/submissions/${paper.id}/edit`}>Edit</a>
                )}
                <ActionForm
                  endpoint={`/api/submissions/${paper.id}`}
                  method="DELETE"
                  label="Delete"
                  confirm="Delete this submission and its notes?"
                  inline
                />
              </div>
            }
          >
            {i > 0 && <hr />}
            <article className="paper">
              <p className="byline">
                {paper.contributor.username} ·{" "}
                <time dateTime={paper.created_at}>
                  {new Intl.DateTimeFormat("en", {
                    year: "numeric",
                    month: "short",
                    day: "numeric",
                    timeZone: "UTC",
                  }).format(new Date(paper.created_at))}
                </time>
              </p>
              <h2>
                {paper.original_url ? (
                  <a href={paper.original_url}>{paper.title}</a>
                ) : (
                  paper.title
                )}
              </h2>
              <p className="authors">{paper.authors}</p>
              <PaperDescription>{paper.description}</PaperDescription>
              {paper.pdf_path && (
                <p>
                  <a
                    href={notesUrl(paper.pdf_path)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Notes
                  </a>
                </p>
              )}
            </article>
          </EntryActions>
        ))
      )}
      {!unavailable && (query.page > 1 || hasNext) && (
        <nav className="pagination" aria-label="Feed pages">
          {query.page > 1 ? (
            <a href={pageUrl(query.page - 1)}>Previous</a>
          ) : (
            <span />
          )}
          {hasNext && <a href={pageUrl(query.page + 1)}>Next</a>}
        </nav>
      )}
    </main>
  );
}
