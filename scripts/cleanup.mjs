import { createClient } from "@supabase/supabase-js";
import { cleanupFiles } from "../src/lib/storage.ts";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
  key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key)
  throw new Error("Configure .env.local before running cleanup.");
const client = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});
console.log(await cleanupFiles(client));
