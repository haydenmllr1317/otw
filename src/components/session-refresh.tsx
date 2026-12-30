"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { browserClient } from "../lib/browser-client";
import { configured } from "../lib/public-config";

// Keep refresh active on feed pages too, not only on upload/confirmation pages.
// Server-side getUser and database membership checks still authorize every request.
export default function SessionRefresh() {
  const router = useRouter();
  useEffect(() => {
    if (!configured) return;
    const client = browserClient();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const { data: { subscription } } = client.auth.onAuthStateChange(event => {
      if (event === "TOKEN_REFRESHED" || event === "SIGNED_OUT") {
        clearTimeout(timer);
        timer = setTimeout(() => router.refresh(), 0);
      }
    });
    return () => { clearTimeout(timer); subscription.unsubscribe(); };
  }, [router]);
  return null;
}
