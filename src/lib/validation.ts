export class InputError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}
export const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function text(
  value: unknown,
  label: string,
  maximum: number,
  required = true,
): string {
  if (typeof value !== "string") throw new InputError(`${label} must be text.`);
  const result = value.trim();
  if ((required && !result) || result.length > maximum || /\u0000/.test(result))
    throw new InputError(
      `${label} must contain ${required ? "1" : "0"}–${maximum} characters.`,
    );
  return result;
}
export function email(value: unknown) {
  const result = text(value, "Email", 320).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result))
    throw new InputError("Enter a valid email address.");
  return result;
}
export function username(value: unknown) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,32}$/.test(value))
    throw new InputError(
      "Use 1–32 letters, numbers, underscores, or hyphens, without spaces.",
    );
  return value;
}
export function uuid(value: unknown, label = "Identifier") {
  if (typeof value !== "string" || !UUID.test(value))
    throw new InputError(`${label} is invalid.`);
  return value;
}
export function arxivId(input: string): string | null {
  let value = input.trim().replace(/^arxiv:\s*/i, "");
  if (/^https?:\/\//i.test(value)) {
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      return null;
    }
    if (
      !["arxiv.org", "www.arxiv.org", "export.arxiv.org"].includes(
        url.hostname.toLowerCase(),
      ) ||
      url.username ||
      url.password ||
      url.port
    )
      return null;
    const match = url.pathname.match(/^\/(?:abs|pdf|html)\/(.+?)\/?$/);
    if (!match) return null;
    value = match[1].replace(/\.pdf$/i, "");
  }
  const modern = /^(?:\d{2})(?:0[1-9]|1[0-2])\.\d{4,5}(?:v[1-9]\d*)?$/;
  const legacy =
    /^[a-z]+(?:-[a-z]+)?(?:\.[A-Z]{2})?\/\d{2}(?:0[1-9]|1[0-2])\d{3}(?:v[1-9]\d*)?$/;
  return modern.test(value) || legacy.test(value) ? value : null;
}
export function paperUrl(value: unknown): string | null {
  const input = text(value ?? "", "Paper URL", 2048, false);
  if (!input) return null;
  const id = arxivId(input);
  if (id) return `https://arxiv.org/abs/${id}`;
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new InputError(
      "Enter an http(s) paper URL or a valid arXiv identifier.",
    );
  }
  if (
    !["https:", "http:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    /[\x00-\x20\x7f]/.test(input)
  )
    throw new InputError(
      "Use an http(s) URL without credentials or whitespace.",
    );
  return url.toString();
}
export function submission(input: Record<string, unknown>) {
  return {
    title: text(input.title, "Title", 500),
    authors: text(input.authors, "Authors", 2000),
    description: text(input.description, "Description", 20000),
    original_url: paperUrl(input.url),
  };
}
export function feedQuery(
  page: string | undefined,
  contributor: string | undefined,
) {
  const current = page && /^[1-9]\d{0,3}$/.test(page) ? Number(page) : 1;
  const filter = contributor && UUID.test(contributor) ? contributor : null;
  return {
    page: current,
    contributor: filter,
    from: (current - 1) * 10,
    to: current * 10,
  };
}
export function checkOrigin(origin: string | null, site: string) {
  if (!origin || new URL(site).origin !== origin)
    throw new InputError("This request must come from the OTW website.", 403);
}
