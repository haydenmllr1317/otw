import { XMLParser } from "fast-xml-parser";
import { arxivId, InputError } from "./validation.ts";
export async function retrieveArxiv(
  input: string,
  fetcher: typeof fetch = fetch,
) {
  const id = arxivId(input);
  if (!id)
    throw new InputError(
      "Enter a valid arXiv URL or identifier. You can also fill in the fields manually.",
    );
  const response = await fetcher(
    `https://export.arxiv.org/api/query?id_list=${encodeURIComponent(id)}&max_results=1`,
    {
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: {
        Accept: "application/atom+xml",
        "User-Agent": `OTW/1.0${process.env.ARXIV_CONTACT ? ` (${process.env.ARXIV_CONTACT})` : ""}`,
      },
      // Next caches repeated metadata requests; ordinary test fetchers ignore this.
      ...({ next: { revalidate: 86400 } } as RequestInit),
    },
  );
  if (!response.ok)
    throw new InputError(
      "arXiv is unavailable. Please enter the title and authors manually.",
      502,
    );
  const reader = response.body?.getReader();
  if (!reader)
    throw new InputError(
      "arXiv returned no metadata. Please enter it manually.",
      502,
    );
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 524288) {
      await reader.cancel();
      throw new InputError(
        "arXiv returned an unexpected response. Please enter the metadata manually.",
        502,
      );
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  const xml = new TextDecoder().decode(bytes);
  if (/<!DOCTYPE|<!ENTITY/i.test(xml))
    throw new InputError(
      "arXiv returned unsupported metadata. Please enter it manually.",
      502,
    );
  const parser = new XMLParser({
    ignoreAttributes: true,
    isArray: (name) => ["entry", "author"].includes(name),
    parseTagValue: false,
  });
  const entry = parser.parse(xml)?.feed?.entry?.[0];
  const returned = typeof entry?.id === "string" ? arxivId(entry.id) : null;
  const matches =
    returned &&
    (/v\d+$/.test(id) ? returned === id : returned.replace(/v\d+$/, "") === id);
  const title =
    typeof entry?.title === "string"
      ? entry.title.replace(/\s+/g, " ").trim()
      : "";
  const authors = Array.isArray(entry?.author)
    ? entry.author
        .map((a: { name?: string }) => a.name ?? "")
        .filter(Boolean)
        .join(", ")
    : "";
  if (
    !matches ||
    !title ||
    !authors ||
    title.length > 500 ||
    authors.length > 2000
  )
    throw new InputError(
      "No usable arXiv metadata was found. Please enter the title and authors manually.",
      502,
    );
  return { title, authors, url: `https://arxiv.org/abs/${id}` };
}
