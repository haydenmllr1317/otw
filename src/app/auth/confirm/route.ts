import { NextResponse, type NextRequest } from "next/server";
import { siteUrl, userBackend } from "../../../lib/backend";
export async function GET(request: NextRequest) {
  const hash = request.nextUrl.searchParams.get("token_hash");
  const type = request.nextUrl.searchParams.get("type");
  if (
    hash &&
    hash.length < 2048 &&
    (type === "invite" || type === "magiclink" || type === "email")
  ) {
    const client = await userBackend();
    const { error } = await client.auth.verifyOtp({ token_hash: hash, type });
    if (!error) return NextResponse.redirect(new URL("/onboarding", siteUrl()));
  }
  return NextResponse.redirect(new URL("/sign-in?expired=1", siteUrl()));
}
