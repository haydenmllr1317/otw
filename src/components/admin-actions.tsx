"use client";
import type { ReactNode } from "react";
import EntryActions from "./entry-actions";
export default function AdminActions({
  enabled,
  children,
}: {
  enabled: boolean;
  children: ReactNode;
}) {
  return (
    <EntryActions
      enabled={enabled}
      siteWide
      className="site-surface"
      actions={
        <div className="paper-controls">
          <a href="/admin#invite-email">Invite someone</a>
        </div>
      }
    >
      {children}
    </EntryActions>
  );
}
