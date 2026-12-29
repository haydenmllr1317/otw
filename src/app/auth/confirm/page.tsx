"use client";
import { useEffect, useRef, useState } from "react";
import { createBrowserClient } from "@supabase/ssr";
import { publicUrl, publicKey } from "../../../lib/public-config";
import { callbackCredentials } from "../../../lib/auth-callback";

export default function ConfirmSignIn() {
  const credentials = useRef<ReturnType<typeof callbackCredentials> | null>(
    null,
  );
  const initialized = useRef(false);
  const [ready, setReady] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    credentials.current = callbackCredentials(new URL(window.location.href));
    // Remove credentials from browser history before any further navigation.
    window.history.replaceState(null, "", "/auth/confirm");
    setReady(true);
  }, []);
  async function confirm() {
    if (!credentials.current || pending) return;
    setPending(true);
    setError("");
    try {
      const client = createBrowserClient(publicUrl, publicKey, {
        auth: { detectSessionInUrl: false },
      });
      const input = credentials.current;
      if (input.kind === "invalid") throw new Error(input.message);
      const result =
        input.kind === "session"
          ? await client.auth.setSession(input.session)
          : input.kind === "code"
            ? await client.auth.exchangeCodeForSession(input.code)
            : await client.auth.verifyOtp(input.token);
      if (result.error)
        throw new Error(
          "This sign-in link could not be verified. Request a fresh link and use only the newest email.",
        );
      // A full navigation lets the server read the newly established cookies.
      window.location.replace("/submit");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Sign-in could not be completed. Please try again.",
      );
      setPending(false);
    }
  }
  return (
    <main>
      <h1>Paper of the Week</h1>
      <p>Confirm your sign-in to continue.</p>
      <button disabled={!ready || pending} onClick={confirm}>
        {pending ? "Signing in…" : "Continue signing in"}
      </button>
      {error && (
        <p role="alert" className="form-message">
          {error}
        </p>
      )}
      <p className="form-message">
        <a href="/sign-in">Request a new sign-in link</a>
      </p>
    </main>
  );
}
