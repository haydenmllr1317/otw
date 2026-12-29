type Credentials =
  | {
      kind: "session";
      session: { access_token: string; refresh_token: string };
    }
  | { kind: "code"; code: string }
  | {
      kind: "token";
      token: { token_hash: string; type: "invite" | "magiclink" | "email" };
    }
  | { kind: "invalid"; message: string };
export function callbackCredentials(url: URL): Credentials {
  const fragment = new URLSearchParams(url.hash.slice(1));
  if (fragment.has("error") || url.searchParams.has("error"))
    return {
      kind: "invalid",
      message:
        (fragment.get("error_code") ?? url.searchParams.get("error_code")) === "otp_expired"
          ? "Supabase says this sign-in link has expired or was already used. Request a new link, then open the button in the newest email message."
          : "Supabase could not verify this sign-in link. Open the newest email message; if this repeats, check the email template and sign-in configuration.",
    };
  const access = fragment.get("access_token"),
    refresh = fragment.get("refresh_token");
  if (access && refresh)
    return {
      kind: "session",
      session: { access_token: access, refresh_token: refresh },
    };
  const code = url.searchParams.get("code");
  if (code) return { kind: "code", code };
  const hash = url.searchParams.get("token_hash"),
    type = url.searchParams.get("type");
  if (
    hash &&
    hash.length < 2048 &&
    (type === "invite" || type === "magiclink" || type === "email")
  )
    return { kind: "token", token: { token_hash: hash, type } };
  return {
    kind: "invalid",
    message:
      "This address does not contain a sign-in link. Open the link in your newest email, or request another below.",
  };
}
