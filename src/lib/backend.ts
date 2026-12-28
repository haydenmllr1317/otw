import "server-only";
import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { configured, publicKey, publicUrl } from "./public-config";
import { InputError } from "./validation";
import type { Profile } from "./types";
export function siteUrl() {
  return (process.env.SITE_URL ?? "http://127.0.0.1:3003").replace(/\/$/, "");
}
export function publicBackend() {
  if (!configured)
    throw new InputError("The reading service is not available yet.", 503);
  return createClient(publicUrl, publicKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
export function adminBackend() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key || !configured)
    throw new InputError("This service is not available yet.", 503);
  return createClient(publicUrl, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
export async function userBackend() {
  if (!configured) throw new InputError("Sign-in is not available yet.", 503);
  const jar = await cookies();
  return createServerClient(publicUrl, publicKey, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (values) => {
        try {
          for (const { name, value, options } of values)
            jar.set(name, value, options);
        } catch {
          /* Server Components use the refresh proxy. */
        }
      },
    },
  });
}
export async function viewer() {
  if (!configured) return null;
  const client = await userBackend();
  const {
    data: { user },
  } = await client.auth.getUser();
  if (!user) return null;
  const { data, error } = await client.rpc("my_membership").maybeSingle();
  if (error) throw new Error("Unable to load account access");
  return {
    id: user.id,
    verified: Boolean(user.email_confirmed_at) && !user.is_anonymous,
    profile: data as Profile | null,
  };
}
export async function requireMember(admin = false) {
  const actor = await viewer();
  if (!actor) throw new InputError("Please sign in first.", 401);
  if (!actor.verified || actor.profile?.status !== "active")
    throw new InputError("An active, verified invitation is required.", 403);
  if (admin && actor.profile.role !== "admin")
    throw new InputError("Administrator access is required.", 403);
  return actor;
}
export function notesUrl(path: string) {
  return publicBackend().storage.from("notes").getPublicUrl(path).data
    .publicUrl;
}
