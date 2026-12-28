import { test } from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { publishUpload, cleanupFiles } from "../src/lib/storage.ts";

// In-memory service adapter exercises failure/retry orchestration, not hosted
// Supabase behavior. Actual database permissions have separate PostgreSQL tests.
function service(rows = {}) {
  const tables = {
    note_uploads: [],
    file_deletions: [],
    submissions: [],
    ...rows,
  };
  const buckets = { "pending-notes": new Map(), notes: new Map() };
  const faults = { remove: false };
  function from(name) {
    let predicates = [],
      operation = "select",
      values,
      limit = Infinity,
      single = false;
    const q = {
      select() {
        return q;
      },
      order() {
        return q;
      },
      limit(n) {
        limit = n;
        return q;
      },
      eq(key, value) {
        predicates.push((r) => r[key] === value);
        return q;
      },
      in(key, values) {
        predicates.push((r) => values.includes(r[key]));
        return q;
      },
      lt(key, value) {
        predicates.push((r) => r[key] < value);
        return q;
      },
      update(v) {
        operation = "update";
        values = v;
        return q;
      },
      upsert(v) {
        operation = "upsert";
        values = v;
        return q;
      },
      delete() {
        operation = "delete";
        return q;
      },
      maybeSingle() {
        single = true;
        return q;
      },
      then(resolve, reject) {
        return Promise.resolve()
          .then(() => {
            const matching = tables[name]
              .filter((r) => predicates.every((p) => p(r)))
              .slice(0, limit);
            if (operation === "update")
              matching.forEach((r) => Object.assign(r, values));
            if (
              operation === "upsert" &&
              !tables[name].some((r) => r.path === values.path)
            )
              tables[name].push({ ...values });
            if (operation === "delete")
              tables[name] = tables[name].filter((r) => !matching.includes(r));
            return {
              data: single
                ? matching[0]
                  ? { ...matching[0] }
                  : null
                : matching.map((r) => ({ ...r })),
              error: null,
            };
          })
          .then(resolve, reject);
      },
    };
    return q;
  }
  const client = {
    from,
    storage: {
      from: (bucket) => ({
        async download(path) {
          return { data: buckets[bucket].get(path) ?? null, error: null };
        },
        async upload(path, bytes, options) {
          if (options.upsert !== false) throw new Error("Overwrite permitted");
          if (buckets[bucket].has(path))
            return { error: new Error("Duplicate") };
          buckets[bucket].set(path, new Blob([bytes]));
          return { error: null };
        },
        async remove(paths) {
          if (faults.remove) return { error: new Error("Network unavailable") };
          paths.forEach((path) => buckets[bucket].delete(path));
          return { error: null };
        },
      }),
    },
  };
  return { client, tables, buckets, faults };
}
const upload = () => ({
  id: "upload",
  owner_id: "alice",
  path: "alice/upload.pdf",
  expected_size: 0,
  status: "pending",
  created_at: "2020-01-01T00:00:00.000Z",
});
test("publication validates privately, publishes once, and preserves upload ownership", async () => {
  const pdf = await PDFDocument.create();
  pdf.addPage();
  const bytes = await pdf.save();
  const row = { ...upload(), expected_size: bytes.length };
  const s = service({ note_uploads: [row] });
  s.buckets["pending-notes"].set(row.path, new Blob([bytes]));
  await assert.rejects(() => publishUpload(s.client, "bob", row.id));
  assert.equal(row.status, "pending");
  assert.equal(await publishUpload(s.client, "alice", row.id), row.path);
  assert.equal(row.status, "validated");
  assert.ok(s.buckets.notes.has(row.path));
  assert.equal(s.buckets["pending-notes"].has(row.path), false);
  await assert.rejects(() => publishUpload(s.client, "alice", row.id));
});
test("invalid files never become public and failed removal remains retryable", async () => {
  const row = { ...upload(), expected_size: 8 };
  const s = service({ note_uploads: [row] });
  s.buckets["pending-notes"].set(row.path, new Blob(["not pdf!"]));
  await assert.rejects(() => publishUpload(s.client, "alice", row.id));
  assert.equal(s.buckets.notes.size, 0);
  assert.equal(row.status, "failed");
  assert.equal(s.tables.file_deletions.length, 1);
  s.faults.remove = true;
  assert.deepEqual(await cleanupFiles(s.client), { removed: 0, failed: 1 });
  assert.equal(s.tables.file_deletions.length, 1);
  s.faults.remove = false;
  assert.deepEqual(await cleanupFiles(s.client), { removed: 1, failed: 0 });
  assert.equal(s.tables.file_deletions.length, 0);
  assert.equal(s.buckets["pending-notes"].size, 0);
});
test("cleanup preserves referenced notes and retires abandoned upload reservations", async () => {
  const attached = { ...upload(), status: "attached" };
  const abandoned = {
    ...upload(),
    id: "abandoned",
    path: "alice/abandoned.pdf",
  };
  const s = service({
    note_uploads: [attached, abandoned],
    submissions: [{ id: "paper", pdf_path: attached.path }],
    file_deletions: [{ path: attached.path }],
  });
  s.buckets.notes.set(attached.path, new Blob(["attached"]));
  s.buckets["pending-notes"].set(abandoned.path, new Blob(["abandoned"]));
  assert.deepEqual(await cleanupFiles(s.client), { removed: 1, failed: 0 });
  assert.ok(s.buckets.notes.has(attached.path));
  assert.equal(s.tables.note_uploads.length, 1);
  assert.equal(s.tables.note_uploads[0].status, "attached");
});
