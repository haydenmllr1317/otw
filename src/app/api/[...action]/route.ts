import { NextResponse, type NextRequest } from "next/server";
import {
  adminBackend,
  requireMember,
  siteUrl,
  userBackend,
  viewer,
} from "../../../lib/backend";
import {
  InputError,
  checkOrigin,
  email,
  submission,
  text,
  username,
  uuid,
} from "../../../lib/validation";
import { maxPdfBytes, uploadMetadata } from "../../../lib/pdf";
import { retrieveArticle } from "../../../lib/article-metadata";
import { arxivId } from "../../../lib/validation";
import { retrieveArxiv } from "../../../lib/arxiv";
import {
  cleanupFiles,
  publishUpload,
  queueDeletion,
} from "../../../lib/storage";
export const maxDuration = 60;
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ action: string[] }> };
async function body(request: NextRequest): Promise<Record<string, unknown>> {
  const reader = request.body?.getReader();
  if (!reader) throw new InputError("Missing request.");
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.length;
    if (length > 131072) {
      await reader.cancel();
      throw new InputError("This request is too large.", 413);
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  try {
    const value = JSON.parse(new TextDecoder().decode(bytes));
    if (!value || typeof value !== "object" || Array.isArray(value))
      throw new Error();
    return value;
  } catch {
    throw new InputError("Invalid request.");
  }
}
function databaseError(error: { code?: string } | null, message: string) {
  if (error)
    throw new InputError(
      error.code === "23505"
        ? "That value is already in use. Please choose another."
        : message,
      error.code === "42501" ? 403 : 400,
    );
}
async function handle(request: NextRequest, context: Context) {
  try {
    checkOrigin(request.headers.get("origin"), siteUrl());
    const path = (await context.params).action.join("/");
    const input = await body(request);
    const method = request.method;
    if (method === "POST" && path === "auth/sign-in") {
      const address = email(input.email);
      const client = await userBackend();
      const { error } = await client.auth.signInWithOtp({
        email: address,
        options: {
          shouldCreateUser: false,
          emailRedirectTo: `${siteUrl()}/auth/confirm`,
        },
      });
      if (error) {
        console.error("Sign-in email request:", error.code ?? "delivery error");
        if (error.status === 429) {
          return NextResponse.json(
            { error: "Email sending is temporarily rate-limited. Please wait before trying again; repeated requests will not send a link." },
            { status: 429 },
          );
        }
        if (!error.status || error.status >= 500) {
          return NextResponse.json(
            { error: "The sign-in email could not be sent. Please try again later." },
            { status: 503 },
          );
        }
        // Keep account-existence and invitation errors indistinguishable.
      }
      return NextResponse.json({
        message: "If this address is invited, a sign-in link is on its way.",
      });
    }
    if (method === "POST" && path === "auth/sign-out") {
      const client = await userBackend();
      await client.auth.signOut({ scope: "local" });
      return NextResponse.json({ redirect: "/" });
    }
    if (method === "POST" && path === "onboarding") {
      const actor = await viewer();
      if (!actor?.verified)
        throw new InputError("Please verify your invitation email first.", 403);
      const client = await userBackend();
      const { error } = await client.rpc("complete_profile", {
        p_username: username(input.username),
        p_discipline: text(input.discipline, "Discipline", 80),
      });
      if (error?.code === "23505")
        throw new InputError(
          "That username is already taken, including different capitalization.",
          409,
        );
      databaseError(
        error,
        "This account cannot be activated. Check your invitation.",
      );
      return NextResponse.json({ redirect: "/submit" });
    }
    if (method === "POST" && (path === "metadata" || path === "arxiv")) {
      await requireMember();
      const client = await userBackend();
      const { data: allowed, error: gateError } =
        await client.rpc("claim_arxiv_lookup");
      if (gateError)
        throw new InputError(
          "Metadata retrieval is unavailable. Please enter it manually.",
          503,
        );
      if (!allowed)
        throw new InputError(
          "Please wait a few seconds before another metadata lookup.",
          429,
        );
      try {
        return NextResponse.json(
          await (arxivId(String(input.url ?? "")) ? retrieveArxiv : retrieveArticle)(text(input.url, "Article URL", 2048)),
        );
      } catch (error) {
        if (error instanceof InputError) throw error;
        throw new InputError(
          "The article could not be reached. You can enter the title and authors manually.",
          502,
        );
      }
    }
    if (method === "POST" && path === "uploads") {
      await requireMember();
      const size = uploadMetadata(
        input.name,
        input.type,
        input.size,
        maxPdfBytes(),
      );
      const client = await userBackend();
      const { data: rawUpload, error } = await client
        .rpc("reserve_note_upload", { p_size: size })
        .single();
      databaseError(
        error,
        "Too many unfinished uploads or upload access is unavailable.",
      );
      const data = rawUpload as { id: string; path: string };
      const service = adminBackend();
      const { data: signed, error: signError } = await service.storage
        .from("pending-notes")
        .createSignedUploadUrl(data.path, { upsert: false });
      if (signError || !signed) {
        await service
          .from("note_uploads")
          .update({ status: "failed" })
          .eq("id", data.id);
        throw new InputError(
          "Could not start the PDF upload. Please try again.",
          503,
        );
      }
      return NextResponse.json({
        id: data.id,
        path: data.path,
        token: signed.token,
      });
    }
    if (path === "submissions" || path.startsWith("submissions/")) {
      const actor = await requireMember();
      const client = await userBackend();
      const id =
        path === "submissions" ? null : uuid(path.slice("submissions/".length));
      if (
        (method === "POST" && id) ||
        (method !== "POST" && !id) ||
        !["POST", "PATCH", "DELETE"].includes(method)
      )
        throw new InputError("Not found.", 404);
      let existing: {
        contributor_id: string;
        pdf_path: string | null;
        updated_at: string;
      } | null = null;
      if (id) {
        const { data, error } = await client
          .from("submissions")
          .select("contributor_id,pdf_path,updated_at")
          .eq("id", id)
          .maybeSingle();
        if (error || !data) throw new InputError("Submission not found.", 404);
        existing = data;
      }
      if (
        existing &&
        existing.contributor_id !== actor.id &&
        !(method === "DELETE" && actor.profile?.role === "admin")
      )
        throw new InputError("You can edit only your own submissions.", 403);
      if (method === "DELETE") {
        const { error } = await client
          .from("submissions")
          .delete()
          .eq("id", id!);
        databaseError(error, "Could not remove this submission.");
        try {
          await cleanupFiles(adminBackend());
        } catch {
          console.error("File cleanup deferred");
        }
        return NextResponse.json({ redirect: "/?removed=1" });
      }
      const fields = submission(input);
      let pathToAttach = existing?.pdf_path ?? null;
      let newPath: string | null = null;
      const uploadId = input.uploadId ? uuid(input.uploadId, "Upload") : null;
      if (input.removeNotes === true) pathToAttach = null;
      try {
        if (uploadId) {
          newPath = await publishUpload(adminBackend(), actor.id, uploadId);
          pathToAttach = newPath;
        }
        if (id) {
          if (
            typeof input.updatedAt !== "string" ||
            input.updatedAt !== existing!.updated_at
          )
            throw new InputError(
              "This paper changed while you were editing. Reload before saving.",
              409,
            );
          const { data, error } = await client
            .from("submissions")
            .update({ ...fields, pdf_path: pathToAttach })
            .eq("id", id)
            .eq("updated_at", input.updatedAt)
            .select("id")
            .maybeSingle();
          databaseError(error, "Could not save these changes.");
          if (!data)
            throw new InputError(
              "This paper changed while you were editing. Reload before saving.",
              409,
            );
        } else {
          const { error } = await client
            .from("submissions")
            .insert({
              ...fields,
              contributor_id: actor.id,
              pdf_path: pathToAttach,
            });
          databaseError(error, "Could not publish this paper.");
        }
      } catch (error) {
        if (newPath) await queueDeletion(adminBackend(), newPath);
        throw error;
      } finally {
        try {
          await cleanupFiles(adminBackend());
        } catch {
          console.error("File cleanup deferred");
        }
      }
      return NextResponse.json({ redirect: "/?saved=1" });
    }
    if (path.startsWith("admin/") && method === "POST") {
      await requireMember(true);
      const client = await userBackend();
      if (path === "admin/invite") {
        const address = email(input.email);
        const { data: invitation, error } = await client.rpc(
          "create_invitation",
          { p_email: address },
        );
        databaseError(
          error,
          "This person has already joined, or the invitation could not be created.",
        );
        const service = adminBackend();
        const { data, error: inviteError } =
          await service.auth.admin.inviteUserByEmail(address, {
            redirectTo: `${siteUrl()}/auth/confirm`,
          });
        if (inviteError || !data.user) {
          await service
            .from("invitations")
            .update({ delivery_error: inviteError?.code ?? "delivery_failed" })
            .eq("id", invitation);
          throw new InputError(
            "The invitation could not be sent. Check email delivery and try again.",
            502,
          );
        }
        const { error: bindError } = await service.rpc("bind_invitation", {
          p_invitation: invitation,
          p_user: data.user.id,
        });
        databaseError(
          bindError,
          "The invitation was sent but could not be activated. Retry this invitation.",
        );
        return NextResponse.json({
          message: "Invitation sent.",
          refresh: true,
        });
      }
      if (path === "admin/revoke") {
        const { error } = await client.rpc("revoke_contributor", {
          p_user: uuid(input.userId),
        });
        databaseError(error, "This account cannot be revoked.");
        return NextResponse.json({
          message: "Posting access revoked.",
          refresh: true,
        });
      }
      if (path === "admin/cleanup") {
        const result = await cleanupFiles(adminBackend());
        return NextResponse.json({
          message: `Removed ${result.removed} unused files.${result.failed ? " Some files could not be removed; retry later." : ""}`,
        });
      }
    }
    throw new InputError("Not found.", 404);
  } catch (error) {
    if (error instanceof InputError)
      return NextResponse.json(
        { error: error.message },
        { status: error.status },
      );
    console.error(
      "OTW request failed:",
      error instanceof Error ? error.name : "unknown",
    );
    return NextResponse.json(
      { error: "The request could not be completed. Please try again." },
      { status: 500 },
    );
  }
}
export const POST = handle;
export const PATCH = handle;
export const DELETE = handle;
