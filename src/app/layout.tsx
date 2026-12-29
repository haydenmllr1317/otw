import type { Metadata } from "next";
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
  const actor = await viewer();
  const administrator = Boolean(
    actor?.verified &&
    actor.profile?.status === "active" &&
    actor.profile.role === "admin",
  );
  return (
    <html lang="en" className={spaceGrotesk.variable}>
      <body>
        <AdminActions enabled={administrator}>{children}</AdminActions>
      </body>
    </html>
  );
}
