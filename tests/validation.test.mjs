import { test } from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import {
  arxivId,
  paperUrl,
  username,
  submission,
  feedQuery,
  checkOrigin,
} from "../src/lib/validation.ts";
import { retrieveArxiv } from "../src/lib/arxiv.ts";
import {
  validatePdf,
  uploadMetadata,
  DEFAULT_MAX_PDF_BYTES,
} from "../src/lib/pdf.ts";

test("arXiv input normalizes abstracts, PDFs, HTML, legacy and versioned identifiers", () => {
  for (const input of [
    "2412.12345v2",
    "arXiv:2412.12345v2",
    "https://arxiv.org/abs/2412.12345v2",
    "https://arxiv.org/pdf/2412.12345v2.pdf?download=1",
    "https://arxiv.org/html/2412.12345v2",
  ]) {
    assert.equal(arxivId(input), "2412.12345v2");
    assert.equal(paperUrl(input), "https://arxiv.org/abs/2412.12345v2");
  }
  assert.equal(arxivId("hep-th/9901001v3"), "hep-th/9901001v3");
  for (const bad of [
    "https://arxiv.org.evil.test/abs/2412.12345",
    "https://arxiv.org@evil.test/pdf/2412.12345",
    "https://",
    "2413.12345",
    "2412.12345v0",
    "http://127.0.0.1/abs/2412.12345",
  ])
    assert.equal(arxivId(bad), null);
  assert.equal(paperUrl(""), null);
});

test("manual papers remain supported and unsafe URLs and invalid usernames are rejected", () => {
  assert.equal(
    paperUrl("https://example.org/paper"),
    "https://example.org/paper",
  );
  for (const bad of [
    "javascript:alert(1)",
    "data:text/html,x",
    "https://user:password@example.org",
    "not a URL",
  ])
    assert.throws(() => paperUrl(bad));
  assert.equal(username("Hayden_2-Quantum"), "Hayden_2-Quantum");
  for (const bad of ["two words", " x", "<img>", "a".repeat(33)])
    assert.throws(() => username(bad));
  assert.equal(
    submission({
      title: "Title",
      authors: "Authors",
      description: "Line one\nLine two",
      url: "",
    }).description,
    "Line one\nLine two",
  );
  assert.throws(() =>
    submission({ title: "", authors: "A", description: "B" }),
  );
});

test("arXiv requests use only the fixed API host and preserve selected versions", async () => {
  let requested;
  const xml =
    "<feed><entry><id>http://arxiv.org/abs/2412.12345v2</id><title>A &amp; B\n study</title><author><name>A. Author</name></author><author><name>B. Author</name></author></entry></feed>";
  const result = await retrieveArxiv("2412.12345v2", async (url, options) => {
    requested = { url, options };
    return new Response(xml);
  });
  assert.equal(result.title, "A & B study");
  assert.equal(result.authors, "A. Author, B. Author");
  assert.equal(result.url, "https://arxiv.org/abs/2412.12345v2");
  assert.equal(new URL(requested.url).hostname, "export.arxiv.org");
  assert.equal(requested.options.redirect, "error");
  let called = false;
  await assert.rejects(() =>
    retrieveArxiv("http://127.0.0.1/private", async () => {
      called = true;
      return new Response("");
    }),
  );
  assert.equal(called, false);
  for (const response of [
    new Response("unavailable", { status: 503 }),
    new Response("<feed/>"),
    new Response("<!DOCTYPE x><feed/>"),
    new Response("x".repeat(524289)),
  ])
    await assert.rejects(() =>
      retrieveArxiv("2412.12345", async () => response),
    );
  await assert.rejects(() =>
    retrieveArxiv("2412.12345v3", async () => new Response(xml)),
  );
  await assert.rejects(() =>
    retrieveArxiv("2412.12345", async () => {
      throw new Error("offline");
    }),
  );
});

test("PDF validation checks size, MIME, structure, and readable pages on the server", async () => {
  const doc = await PDFDocument.create();
  doc.addPage();
  const bytes = await doc.save();
  await validatePdf(bytes, bytes.length);
  assert.equal(
    uploadMetadata("notes.pdf", "application/pdf", bytes.length),
    bytes.length,
  );
  assert.throws(() => uploadMetadata("notes.html", "text/html", 10));
  assert.throws(() =>
    uploadMetadata("notes.pdf", "application/pdf", DEFAULT_MAX_PDF_BYTES + 1),
  );
  await assert.rejects(() => validatePdf(bytes, bytes.length + 1));
  await assert.rejects(() =>
    validatePdf(new TextEncoder().encode("<html>hi</html>"), 15),
  );
  const fake = new TextEncoder().encode("%PDF-1.7 not a PDF %%EOF");
  await assert.rejects(() => validatePdf(fake, fake.length));
  const empty = await PDFDocument.create();
  const noPages = await empty.save({ addDefaultPage: false });
  await assert.rejects(() => validatePdf(noPages, noPages.length));
});

test("pagination resets invalid values and cookie mutations require the same origin", () => {
  const id = "10000000-0000-4000-8000-000000000002";
  assert.deepEqual(feedQuery("2", id), {
    page: 2,
    contributor: id,
    from: 10,
    to: 20,
  });
  assert.deepEqual(feedQuery("-1", "bad"), {
    page: 1,
    contributor: null,
    from: 0,
    to: 10,
  });
  assert.doesNotThrow(() =>
    checkOrigin("https://otw.example", "https://otw.example"),
  );
  for (const origin of [
    null,
    "https://evil.example",
    "https://otw.example.evil.test",
  ])
    assert.throws(() => checkOrigin(origin, "https://otw.example"));
});
