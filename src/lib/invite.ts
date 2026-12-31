import type { SupabaseClient } from "@supabase/supabase-js";
import { InputError } from "./validation.ts";

// A shared Auth account may already exist after an earlier invitation or Catalog signup.
export async function inviteContributor(
  service: SupabaseClient,
  address: string,
  invitation: string,
  redirectTo: string,
) {
  let existing: { id: string } | undefined;
  for (let page = 1; ; page++) {
    const { data, error } = await service.auth.admin.listUsers({ page, perPage: 250 });
    if (error) throw new Error("Unable to inspect existing accounts");
    existing = data.users.find(user => user.email?.toLowerCase() === address.toLowerCase());
    if (existing || data.users.length < 250) break;
  }
  async function bind(user: string) {
    const { error } = await service.rpc("bind_invitation", { p_invitation: invitation, p_user: user });
    if (error) throw new InputError("The invitation could not be linked to this account. Please retry.", 502);
  }
  async function deliveryFailure(error: { code?: string; status?: number } | null) {
    await service.from("invitations").update({ delivery_error: error?.code ?? "delivery_failed" }).eq("id", invitation);
    throw new InputError(
      error?.status === 429
        ? "Email sending is temporarily rate-limited. Please wait before retrying."
        : "The sign-in email could not be sent. Check email delivery and retry.",
      error?.status === 429 ? 429 : 502,
    );
  }
  if (existing) {
    // Bind only the administrator-created invitation; this does not reactivate revoked members.
    await bind(existing.id);
    const { error } = await service.auth.signInWithOtp({
      email: address,
      options: { shouldCreateUser: false, emailRedirectTo: redirectTo },
    });
    if (error) await deliveryFailure(error);
  } else {
    const { data, error } = await service.auth.admin.inviteUserByEmail(address, { redirectTo });
    if (error || !data.user) await deliveryFailure(error);
    else await bind(data.user.id);
  }
}
