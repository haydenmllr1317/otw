"use client";
import { createBrowserClient } from "@supabase/ssr";
import { publicUrl, publicKey } from "./public-config";
export function browserClient() {
  return createBrowserClient(publicUrl, publicKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });
}
