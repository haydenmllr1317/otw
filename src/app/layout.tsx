import SessionRefresh from "../components/session-refresh";
import type { Metadata } from "next";
import Script from "next/script";
import { localOriginScript } from "../lib/local-origin";
import { Space_Grotesk } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";
import AdminActions from "../components/admin-actions";
import { viewer } from "../lib/backend";
const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-space-grotesk",
});
export const metadata: Metadata = {
  title: "Paper of the Week",
  description: "Papers and personal reading notes.",
};
export default async function Layout({ children }: { children: ReactNode }) {
  const canonicalScript = localOriginScript(
    process.env.SITE_URL ?? "http://127.0.0.1:3003",
    process.env.NODE_ENV === "development",
  );
  const actor = await viewer();
  const administrator = Boolean(
    actor?.verified &&
    actor.profile?.status === "active" &&
    actor.profile.role === "admin",
  );
  return (
    <html lang="en" className={spaceGrotesk.variable}>
      <head>
        {canonicalScript && (
          <Script
            id="canonical-local-origin"
            strategy="beforeInteractive"
            dangerouslySetInnerHTML={{ __html: canonicalScript }}
          />
        )}
      </head>
      <body>
        <SessionRefresh />
        <AdminActions enabled={administrator}>{children}</AdminActions>
      </body>
    </html>
  );
}
