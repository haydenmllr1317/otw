import { createClient } from "@supabase/supabase-js";
import { email } from "../src/lib/validation.ts";
const address = email(process.argv[2]);
const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
  key = process.env.SUPABASE_SERVICE_ROLE_KEY,
  site = process.env.SITE_URL;
if (!url || !key || !site)
  throw new Error(
    "Set the Supabase URL, server-only key, and SITE_URL in .env.local first.",
  );
const client = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const { data: invitation, error } = await client.rpc("prepare_first_admin", {
  p_email: address,
});
if (error) throw new Error(error.message);
const { data, error: sendError } = await client.auth.admin.inviteUserByEmail(
  address,
  { redirectTo: `${site.replace(/\/$/, "")}/auth/confirm` },
);
if (sendError || !data.user) {
  await client
    .from("invitations")
    .update({ delivery_error: sendError?.code ?? "delivery_failed" })
    .eq("id", invitation);
  throw new Error(
    "Invitation delivery failed. Check Supabase Auth email/SMTP settings, then retry.",
  );
}
const { error: bindError } = await client.rpc("bind_invitation", {
  p_invitation: invitation,
  p_user: data.user.id,
});
if (bindError)
  throw new Error(
    "The invitation was sent but account binding failed. Retry setup or inspect the invitation in the project dashboard.",
  );
console.log(
  "Administrator invitation sent. Open it, verify the email, and choose your username and discipline.",
);
