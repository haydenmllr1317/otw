import type { SupabaseClient } from "@supabase/supabase-js";
import { InputError } from "./validation.ts";
import { maxPdfBytes, validatePdf } from "./pdf.ts";
export async function queueDeletion(client: SupabaseClient, path: string) {
  const { error } = await client
    .from("file_deletions")
    .upsert({ path }, { onConflict: "path", ignoreDuplicates: true });
  if (error) throw new Error("Unable to record file cleanup");
}
export async function publishUpload(
  client: SupabaseClient,
  owner: string,
  id: string,
) {
  const { data: upload, error } = await client
    .from("note_uploads")
    .update({ status: "processing" })
    .eq("id", id)
    .eq("owner_id", owner)
    .eq("status", "pending")
    .select("path,expected_size")
    .maybeSingle();
  if (error || !upload)
    throw new InputError(
      "This upload is unavailable or has already been used.",
      409,
    );
  try {
    const { data: file, error: downloadError } = await client.storage
      .from("pending-notes")
      .download(upload.path);
    if (downloadError || !file)
      throw new InputError(
        "The PDF upload is incomplete. Please choose the file again.",
      );
    if (file.size > maxPdfBytes())
      throw new InputError("The uploaded PDF exceeds the size limit.");
    const bytes = new Uint8Array(await file.arrayBuffer());
    await validatePdf(bytes, upload.expected_size, maxPdfBytes());
    const { error: publishError } = await client.storage
      .from("notes")
      .upload(upload.path, bytes, {
        contentType: "application/pdf",
        upsert: false,
        cacheControl: "3600",
      });
    if (publishError) throw new Error("Unable to publish the validated PDF");
    const { error: readyError } = await client
      .from("note_uploads")
      .update({ status: "validated" })
      .eq("id", id)
      .eq("status", "processing");
    if (readyError) throw new Error("Unable to finalize the PDF");
    // The periodic/manual sweep also removes staging files if this call fails.
    await client.storage.from("pending-notes").remove([upload.path]);
    return upload.path as string;
  } catch (error) {
    await client
      .from("note_uploads")
      .update({ status: "failed" })
      .eq("id", id)
      .eq("status", "processing");
    await queueDeletion(client, upload.path);
    throw error;
  }
}
export async function cleanupFiles(client: SupabaseClient) {
  // Expired tokens cannot create a new file after this 24-hour grace period.
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { data: stale, error: staleError } = await client
    .from("note_uploads")
    .select("path")
    .in("status", ["pending", "processing", "validated", "failed"])
    .lt("created_at", cutoff)
    .order("created_at")
    .limit(100);
  if (staleError) throw new Error("Unable to inspect expired uploads");
  for (const row of stale ?? []) await queueDeletion(client, row.path);
  const { data: queue, error } = await client
    .from("file_deletions")
    .select("path")
    .order("created_at")
    .limit(100);
  if (error) throw new Error("Unable to inspect file cleanup");
  let removed = 0,
    failed = 0;
  for (const { path } of queue ?? []) {
    // Claim unfinished uploads before checking references so they cannot be
    // attached between the reference check and the Storage deletion. The
    // submission trigger locks this same row before attaching it.
    const { error: claimError } = await client
      .from("note_uploads")
      .update({ status: "failed" })
      .eq("path", path)
      .in("status", ["pending", "processing", "validated"]);
    if (claimError) {
      failed++;
      continue;
    }
    const { data: references, error: readError } = await client
      .from("submissions")
      .select("id")
      .eq("pdf_path", path)
      .limit(1);
    if (readError) {
      failed++;
      continue;
    }
    if (references?.length) {
      await client.from("file_deletions").delete().eq("path", path);
      continue;
    }
    const results = await Promise.all(
      ["pending-notes", "notes"].map((bucket) =>
        client.storage.from(bucket).remove([path]),
      ),
    );
    if (results.some((result) => result.error)) {
      failed++;
      continue;
    }
    const { error: metadataError } = await client
      .from("note_uploads")
      .delete()
      .eq("path", path);
    if (metadataError) {
      failed++;
      continue;
    }
    const { error: queueError } = await client
      .from("file_deletions")
      .delete()
      .eq("path", path);
    if (queueError) {
      failed++;
      continue;
    }
    removed++;
  }
  // Successfully attached files may still have a staging copy after a network failure.
  const { data: attached } = await client
    .from("note_uploads")
    .select("path")
    .eq("status", "attached")
    .lt("created_at", cutoff)
    .limit(100);
  if (attached?.length)
    await client.storage
      .from("pending-notes")
      .remove(attached.map((row) => row.path));
  return { removed, failed };
}
