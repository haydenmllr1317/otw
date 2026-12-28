import { notFound, redirect } from "next/navigation";
import Header from "../../components/header";
import ActionForm from "../../components/action-form";
import { userBackend, viewer } from "../../lib/backend";
import type { Invitation, Profile } from "../../lib/types";
export default async function Admin() {
  const actor = await viewer();
  if (!actor) redirect("/sign-in");
  if (
    !actor.verified ||
    actor.profile?.role !== "admin" ||
    actor.profile.status !== "active"
  )
    notFound();
  const client = await userBackend();
  const [members, invites] = await Promise.all([
    client.rpc("admin_contributors"),
    client
      .from("invitations")
      .select("id,email,auth_user_id,created_at,accepted_at,delivery_error")
      .is("accepted_at", null)
      .order("created_at", { ascending: false }),
  ]);
  if (members.error || invites.error)
    throw new Error("Could not load administration");
  return (
    <main>
      <Header actor={actor} />
      <h2>Invite a contributor</h2>
      <ActionForm endpoint="/api/admin/invite" label="Send invitation">
        <label htmlFor="invite-email">Email</label>
        <input
          id="invite-email"
          name="email"
          type="email"
          required
          maxLength={320}
        />
      </ActionForm>
      <hr />
      <h2>Contributors</h2>
      <ul className="admin-list">
        {(members.data as Profile[]).map((p) => (
          <li key={p.id}>
            {p.username ?? "Awaiting profile"}
            {p.discipline ? ` - ${p.discipline}` : ""} · {p.status}
            {p.role === "admin" ? " · administrator" : ""}
            {p.role !== "admin" && p.status !== "revoked" && (
              <ActionForm
                endpoint="/api/admin/revoke"
                label="Revoke"
                confirm="Revoke this contributor’s posting access?"
                inline
              >
                <input type="hidden" name="userId" value={p.id} />
              </ActionForm>
            )}
          </li>
        ))}
      </ul>
      <hr />
      <h2>Pending invitations</h2>
      {invites.data.length ? (
        <ul className="admin-list">
          {(invites.data as Invitation[]).map((i) => (
            <li key={i.id}>
              {i.email} ·{" "}
              {i.delivery_error
                ? "Delivery failed; retry the invitation above."
                : "Awaiting acceptance"}
            </li>
          ))}
        </ul>
      ) : (
        <p>No pending invitations.</p>
      )}
      <hr />
      <h2>Files</h2>
      <ActionForm endpoint="/api/admin/cleanup" label="Clean up unused files" />
    </main>
  );
}
