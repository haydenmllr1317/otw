import { lookup } from "node:dns/promises";
import { request as httpRequest, type IncomingHttpHeaders } from "node:http";
import { request as httpsRequest } from "node:https";
import { Readable } from "node:stream";
import ipaddr from "ipaddr.js";
import { load } from "cheerio";
import { InputError, paperUrl } from "./validation.ts";

const MAX_BYTES = 1024 * 1024;
const failure = () => new InputError("Article details could not be retrieved. Enter the title and authors manually.", 502);
type Address = { address: string; family: number };
type Page = { status: number; headers: IncomingHttpHeaders; body: Readable };
export function publicAddress(address: string) {
  try { return ipaddr.parse(address).range() === "unicast"; } catch { return false; }
}
export function articleUrl(input: string) {
  const value = paperUrl(input);
  if (!value) throw new InputError("Enter an article URL.");
  const url = new URL(value);
  if (url.port || !url.hostname.includes(".") || url.hostname.endsWith(".localhost") || url.hostname.endsWith(".local"))
    throw new InputError("Use a public article URL on a standard web port.");
  url.hash = "";
  return url;
}
function requestPage(url: URL, address: Address, signal: AbortSignal): Promise<Page> {
  return new Promise((resolve, reject) => {
    const request = (url.protocol === "https:" ? httpsRequest : httpRequest)(url, {
      signal,
      agent: false,
      family: address.family,
      // Pin the validated address; preserve the original Host and TLS name.
      lookup: (_hostname, _options, callback) => callback(null, address.address, address.family),
      headers: { Accept: "text/html, application/xhtml+xml", "Accept-Encoding": "identity", "User-Agent": "OTW/1.0 (article metadata)" },
    }, response => resolve({ status: response.statusCode ?? 0, headers: response.headers, body: response }));
    request.on("error", reject);
    request.end();
  });
}
export async function articleHtml(input: string, dependencies: {
  resolve?: (hostname: string) => Promise<Address[]>;
  request?: (url: URL, address: Address, signal: AbortSignal) => Promise<Page>;
} = {}) {
  const resolve = dependencies.resolve ?? (hostname => lookup(hostname, { all: true }));
  const send = dependencies.request ?? requestPage;
  const signal = AbortSignal.timeout(10000);
  let url = articleUrl(input);
  for (let redirect = 0; redirect <= 3; redirect++) {
    const addresses = await new Promise<Address[]>((done, reject) => {
      signal.throwIfAborted();
      const abort = () => reject(failure());
      signal.addEventListener("abort", abort, { once: true });
      resolve(url.hostname).then(done, reject).finally(() => signal.removeEventListener("abort", abort));
    });
    if (!addresses.length || addresses.some(a => !publicAddress(a.address)))
      throw new InputError("Use a publicly accessible article URL.");
    const response = await send(url, addresses[0], signal);
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      response.body.destroy();
      if (!response.headers.location || redirect === 3) throw failure();
      const next = articleUrl(new URL(response.headers.location, url).href);
      if (url.protocol === "https:" && next.protocol !== "https:") throw failure();
      url = next;
      continue;
    }
    if (response.status !== 200 || !/^(text\/html|application\/xhtml\+xml)(;|$)/i.test(response.headers["content-type"] ?? "") ||
      (response.headers["content-encoding"] && response.headers["content-encoding"] !== "identity") ||
      Number(response.headers["content-length"] ?? 0) > MAX_BYTES) {
      response.body.destroy(); throw failure();
    }
    const chunks: Buffer[] = []; let length = 0;
    try {
      for await (const chunk of response.body) {
        const bytes = Buffer.from(chunk); length += bytes.length;
        if (length > MAX_BYTES) throw failure();
        chunks.push(bytes);
      }
    } finally { response.body.destroy(); }
    return { html: Buffer.concat(chunks).toString("utf8"), url: url.href };
  }
  throw failure();
}
export function extractArticle(html: string, url: string) {
  const $ = load(html);
  const clean = (value: unknown, max: number) => typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const meta = (names: string[]) => {
    for (const name of names) {
      const values = $("meta").filter((_, el) => ($(el).attr("name") ?? $(el).attr("property") ?? "").toLowerCase() === name)
        .map((_, el) => $(el).attr("content") ?? "").get().filter(Boolean);
      if (values.length) return values.join(", ");
    }
    return "";
  };
  const articles: Record<string, unknown>[] = [];
  function visit(value: unknown, depth = 0) {
    if (depth > 8 || !value || typeof value !== "object") return;
    if (Array.isArray(value)) { value.forEach(v => visit(v, depth + 1)); return; }
    const node = value as Record<string, unknown>;
    const types = Array.isArray(node["@type"]) ? node["@type"] : [node["@type"]];
    if (types.some(type => typeof type === "string" && /(?:Article|BlogPosting|NewsArticle)$/.test(type))) articles.push(node);
    visit(node["@graph"], depth + 1);
    visit(node.mainEntity, depth + 1);
  }
  $('script[type="application/ld+json"]').each((_, el) => {
    try { visit(JSON.parse($(el).text())); } catch { /* Ignore malformed publisher metadata. */ }
  });
  const article = articles[0];
  const authors = article?.author;
  const names = (Array.isArray(authors) ? authors : [authors]).map(a => typeof a === "string" ? a : a && typeof a === "object" ? (a as { name?: unknown }).name : "").filter(a => typeof a === "string").join(", ");
  const title = clean(meta(["citation_title", "og:title", "twitter:title"]) || article?.headline || article?.name || $("title").first().text(), 500);
  const author = clean(meta(["citation_author", "author", "dc.creator", "dcterms.creator"]) || names || $('[rel="author"]').first().text(), 2000);
  if (!title && !author) throw failure();
  return { title, authors: author, url };
}
export async function retrieveArticle(input: string) {
  try { const page = await articleHtml(input); return extractArticle(page.html, page.url); }
  catch (error) { if (error instanceof InputError) throw error; throw failure(); }
}
