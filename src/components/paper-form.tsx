"use client";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createBrowserClient } from "@supabase/ssr";
import { publicUrl, publicKey } from "../lib/public-config";
import { arxivId, submission } from "../lib/validation";
import type { Submission } from "../lib/types";
export default function PaperForm({
  existing,
  maxBytes,
  notes,
}: {
  existing?: Submission;
  maxBytes: number;
  notes?: string;
}) {
  const [url, setUrl] = useState(existing?.original_url ?? ""),
    [title, setTitle] = useState(existing?.title ?? ""),
    [authors, setAuthors] = useState(existing?.authors ?? ""),
    [description, setDescription] = useState(existing?.description ?? "");
  const [file, setFile] = useState<File | null>(null),
    [removeNotes, setRemoveNotes] = useState(false),
    [pending, setPending] = useState(false),
    [metadataPending, setMetadataPending] = useState(false),
    [message, setMessage] = useState(""),
    [error, setError] = useState("");
  const router = useRouter();
  async function api(path: string, body: object, method = "POST") {
    const r = await fetch(path, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const result = await r.json();
    if (!r.ok) throw new Error(result.error ?? "Please try again.");
    return result;
  }
  async function metadata() {
    setMetadataPending(true);
    setError("");
    setMessage("Retrieving arXiv details…");
    try {
      const result = await api("/api/arxiv", { url });
      setUrl(result.url);
      setTitle(result.title);
      setAuthors(result.authors);
      setMessage("Title and authors retrieved. You can edit them below.");
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Enter the title and authors manually.",
      );
      setMessage("");
    } finally {
      setMetadataPending(false);
    }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    setMessage("Saving…");
    try {
      submission({ url, title, authors, description });
      let uploadId: string | undefined;
      if (file) {
        if (
          file.type !== "application/pdf" ||
          file.size > maxBytes ||
          file.size < 1
        )
          throw new Error(
            `Choose a PDF no larger than ${maxBytes / 1024 / 1024} MB.`,
          );
        setMessage("Preparing notes upload…");
        const upload = await api("/api/uploads", {
          name: file.name,
          type: file.type,
          size: file.size,
        });
        setMessage("Uploading notes…");
        const client = createBrowserClient(publicUrl, publicKey);
        const { error } = await client.storage
          .from("pending-notes")
          .uploadToSignedUrl(upload.path, upload.token, file, {
            contentType: "application/pdf",
          });
        if (error) throw new Error("The upload failed. Please try again.");
        uploadId = upload.id;
      }
      setMessage(file ? "Validating notes and saving…" : "Saving…");
      const result = await api(
        existing ? `/api/submissions/${existing.id}` : "/api/submissions",
        {
          url,
          title,
          authors,
          description,
          uploadId,
          removeNotes,
          updatedAt: existing?.updated_at,
        },
        existing ? "PATCH" : "POST",
      );
      setMessage("Saved.");
      router.push(result.redirect);
      router.refresh();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "The paper could not be saved.",
      );
      setMessage("");
    } finally {
      setPending(false);
    }
  }
  return (
    <form onSubmit={submit}>
      <label htmlFor="paper-url">
        Paper URL <span className="secondary">(optional)</span>
      </label>
      <input
        id="paper-url"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        maxLength={2048}
        autoComplete="off"
        disabled={pending || metadataPending}
        aria-describedby="url-help"
      />
      <p id="url-help" className="field-help">
        arXiv link, identifier, or another paper URL.
      </p>
      <button
        type="button"
        className="text-button metadata-button"
        onClick={metadata}
        disabled={!arxivId(url) || pending || metadataPending}
      >
        {metadataPending ? "Retrieving…" : "Retrieve arXiv details"}
      </button>
      <label htmlFor="paper-title">Title</label>
      <input
        id="paper-title"
        required
        maxLength={500}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        disabled={pending || metadataPending}
      />
      <label htmlFor="paper-authors">Authors</label>
      <input
        id="paper-authors"
        required
        maxLength={2000}
        value={authors}
        onChange={(e) => setAuthors(e.target.value)}
        disabled={pending || metadataPending}
      />
      <label htmlFor="paper-description">Description</label>
      <textarea
        id="paper-description"
        required
        maxLength={20000}
        rows={9}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        disabled={pending}
        aria-describedby="description-help"
      />
      <p id="description-help" className="field-help">
        Your notes in plain text or basic Markdown. Line breaks are preserved.
      </p>
      <label htmlFor="paper-notes">
        Notes / annotations <span className="secondary">(PDF, optional)</span>
      </label>
      <input
        id="paper-notes"
        type="file"
        accept="application/pdf,.pdf"
        onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        disabled={pending}
        aria-describedby="notes-help"
      />
      <p id="notes-help" className="field-help">
        Up to {maxBytes / 1024 / 1024} MB. Uploaded notes will be public.
      </p>
      {notes && (
        <p>
          <a href={notes} target="_blank" rel="noopener noreferrer">
            Current notes
          </a>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={removeNotes}
              onChange={(e) => setRemoveNotes(e.target.checked)}
              disabled={pending}
            />{" "}
            Remove current notes
          </label>
        </p>
      )}
      <button type="submit" disabled={pending || metadataPending}>
        {pending ? "Saving…" : existing ? "Save changes" : "Submit paper"}
      </button>
      {message && (
        <p role="status" className="form-message">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="form-message">
          {error}
        </p>
      )}
    </form>
  );
}
