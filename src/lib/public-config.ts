export const publicUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const publicKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
export const configured = Boolean(publicUrl && publicKey);
