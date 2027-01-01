import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
let db;
const ids = {
  admin: "10000000-0000-4000-8000-000000000001",
  alice: "10000000-0000-4000-8000-000000000002",
  bob: "10000000-0000-4000-8000-000000000003",
  pending: "10000000-0000-4000-8000-000000000004",
  outsider: "10000000-0000-4000-8000-000000000005",
  revoked: "10000000-0000-4000-8000-000000000006",
  unverified: "10000000-0000-4000-8000-000000000007",
};
async function as(role, id, sql, params = []) {
  await db.exec(`reset role; set role ${role};`);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
    id ?? "",
  ]);
  try {
    return await db.query(sql, params);
  } finally {
    await db.exec("reset role");
  }
}
async function denied(fn) {
  await assert.rejects(fn);
}
before(async () => {
  db = new PGlite();
  await db.exec(`
 create role anon; create role authenticated; create role service_role bypassrls;
 create schema auth; create schema storage;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,is_anonymous boolean default false);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema auth to anon,authenticated,service_role;
 grant execute on function auth.uid() to anon,authenticated,service_role;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
 alter table storage.objects enable row level security;
 grant usage on schema storage to anon,authenticated,service_role;
 grant all on storage.objects to anon,authenticated,service_role;
 create policy broad_fixture_policy on storage.objects for all to anon,authenticated using(true) with check(true);
 `);
  await db.exec(
    await readFile(
      new URL("../supabase/migrations/202612270001_otw.sql", import.meta.url),
      "utf8",
    ),
  );
  await db.exec(await readFile(new URL("../supabase/migrations/202701010001_owner_only_submission_deletion.sql", import.meta.url), "utf8"));
  for (const [name, id] of Object.entries(ids)) {
    await db.query(
      "insert into auth.users(id,email,email_confirmed_at) values($1,$2,$3)",
      [
        id,
        `${name}@example.test`,
        ["pending", "unverified"].includes(name)
          ? null
          : new Date().toISOString(),
      ],
    );
    if (name === "outsider") continue;
    await db.query(
      "insert into public.profiles(id,username,discipline,role,status) values($1,$2,$3,$4,$5)",
      [
        id,
        name === "pending" ? null : name,
        name === "pending" ? null : "Testing",
        name === "admin" ? "admin" : "contributor",
        name === "pending"
          ? "invited"
          : name === "revoked"
            ? "revoked"
            : "active",
      ],
    );
  }
  await db.query(
    "insert into public.invitations(email,auth_user_id) values($1,$2)",
    ["pending@example.test", ids.pending],
  );
});
after(async () => {
  await db?.close();
});

test("public profile queries contain no email, role, status, or invitation records", async () => {
  const profiles = await as(
    "anon",
    null,
    "select id,username,discipline from public.profiles",
  );
  assert.equal(profiles.rows.length, 5);
  await denied(() => as("anon", null, "select * from public.profiles"));
  await denied(() => as("anon", null, "select email from public.invitations"));
  const invited = await as(
    "authenticated",
    ids.alice,
    "select email from public.invitations",
  );
  assert.equal(invited.rows.length, 0);
  const admin = await as(
    "authenticated",
    ids.admin,
    "select email from public.invitations",
  );
  assert.equal(admin.rows.length, 1);
  await denied(() =>
    as("authenticated", ids.alice, "select * from public.note_uploads"),
  );
});

test("posting requires a verified, active invited contributor; timestamps are database-owned", async () => {
  const sql =
    "insert into public.submissions(contributor_id,title,authors,description) values($1,'Paper','Author','Notes') returning id,created_at,updated_at";
  await denied(() => as("anon", null, sql, [ids.alice]));
  for (const id of [ids.outsider, ids.pending, ids.revoked, ids.unverified])
    await denied(() => as("authenticated", id, sql, [id]));
  await denied(() => as("authenticated", ids.alice, sql, [ids.bob]));
  const result = await as("authenticated", ids.alice, sql, [ids.alice]);
  assert.ok(result.rows[0].created_at);
  await denied(() =>
    as(
      "authenticated",
      ids.alice,
      "insert into public.submissions(contributor_id,title,authors,description,created_at) values($1,'x','y','z','2000-01-01')",
      [ids.alice],
    ),
  );
  const publicRead = await as(
    "anon",
    null,
    "select title from public.submissions",
  );
  assert.ok(publicRead.rows.length > 0);
});

test("owners alone edit and delete, including administrators; revocation immediately blocks stale sessions", async () => {
  const {
    rows: [paper],
  } = await as(
    "authenticated",
    ids.alice,
    "insert into public.submissions(contributor_id,title,authors,description) values($1,'Editable','Author','Notes') returning id",
    [ids.alice],
  );
  const other = await as(
    "authenticated",
    ids.bob,
    "update public.submissions set title='Wrong' where id=$1 returning id",
    [paper.id],
  );
  assert.equal(other.rows.length, 0);
  const adminEdit = await as(
    "authenticated",
    ids.admin,
    "update public.submissions set title='Wrong' where id=$1 returning id",
    [paper.id],
  );
  assert.equal(adminEdit.rows.length, 0);
  const own = await as(
    "authenticated",
    ids.alice,
    "update public.submissions set title='Edited' where id=$1 returning id",
    [paper.id],
  );
  assert.equal(own.rows.length, 1);
  await denied(() =>
    as(
      "authenticated",
      ids.alice,
      "update public.profiles set role='admin' where id=$1",
      [ids.alice],
    ),
  );
  await denied(() =>
    as("authenticated", ids.alice, "select public.revoke_contributor($1)", [
      ids.bob,
    ]),
  );
  await denied(() =>
    as("authenticated", ids.admin, "select public.revoke_contributor($1)", [
      ids.admin,
    ]),
  );
  await as("authenticated", ids.admin, "select public.revoke_contributor($1)", [
    ids.bob,
  ]);
  await denied(() =>
    as(
      "authenticated",
      ids.bob,
      "insert into public.submissions(contributor_id,title,authors,description) values($1,'x','y','z')",
      [ids.bob],
    ),
  );
  const removed = await as(
    "authenticated",
    ids.admin,
    "delete from public.submissions where id=$1 returning id",
    [paper.id],
  );
  assert.equal(removed.rows.length, 0);
  const ownerRemoved = await as("authenticated", ids.alice, "delete from public.submissions where id=$1 returning id", [paper.id]);
  assert.equal(ownerRemoved.rows.length, 1);
});

test("onboarding is bound to verified email and username uniqueness is case insensitive", async () => {
  await denied(() =>
    as(
      "authenticated",
      ids.outsider,
      "select public.complete_profile('Outsider','Testing')",
    ),
  );
  await denied(() =>
    as(
      "authenticated",
      ids.pending,
      "select public.complete_profile('NewUser','Testing')",
    ),
  );
  await db.query(
    "update auth.users set email_confirmed_at=now(),email=$2 where id=$1",
    [ids.pending, "wrong@example.test"],
  );
  await denied(() =>
    as(
      "authenticated",
      ids.pending,
      "select public.complete_profile('NewUser','Testing')",
    ),
  );
  await db.query("update auth.users set email=$2 where id=$1", [
    ids.pending,
    "pending@example.test",
  ]);
  await denied(() =>
    as(
      "authenticated",
      ids.pending,
      "select public.complete_profile('ALICE','Testing')",
    ),
  );
  for (const name of ["two words", "name@example", "<script>", ""])
    await denied(() =>
      as(
        "authenticated",
        ids.pending,
        "select public.complete_profile($1,$2)",
        [name, "Testing"],
      ),
    );
  await as(
    "authenticated",
    ids.pending,
    "select public.complete_profile('New_User-5','Biology')",
  );
  const result = await as(
    "authenticated",
    ids.pending,
    "select * from public.my_membership()",
  );
  assert.equal(result.rows[0].status, "active");
  const invited = await as(
    "authenticated",
    ids.admin,
    "select accepted_at from public.invitations where auth_user_id=$1",
    [ids.pending],
  );
  assert.ok(invited.rows[0].accepted_at);
  await denied(() =>
    as(
      "authenticated",
      ids.alice,
      "select public.prepare_first_admin('other@example.test')",
    ),
  );
  await denied(() =>
    as(
      "authenticated",
      ids.alice,
      "select public.create_invitation('friend@example.test')",
    ),
  );
  const created = await as(
    "authenticated",
    ids.admin,
    "select public.create_invitation('FRIEND@example.test') id",
  );
  assert.ok(created.rows[0].id);
  await denied(() =>
    as("authenticated", ids.alice, "select public.bind_invitation($1,$2)", [
      created.rows[0].id,
      ids.outsider,
    ]),
  );
  await denied(() =>
    as("service_role", null, "select public.bind_invitation($1,$2)", [
      created.rows[0].id,
      ids.outsider,
    ]),
  );
});

test("only owned, server-validated notes can be attached; deletion is durably queued", async () => {
  const {
    rows: [upload],
  } = await as(
    "authenticated",
    ids.alice,
    "select * from public.reserve_note_upload(100)",
  );
  assert.equal(upload.path, `${ids.alice}/${upload.id}.pdf`);
  await denied(() =>
    as(
      "authenticated",
      ids.alice,
      "update public.note_uploads set status='validated' where id=$1",
      [upload.id],
    ),
  );
  const insert =
    "insert into public.submissions(contributor_id,title,authors,description,pdf_path) values($1,'PDF','Author','Notes',$2) returning id";
  await denied(() =>
    as("authenticated", ids.alice, insert, [ids.alice, upload.path]),
  );
  await as(
    "service_role",
    null,
    "update public.note_uploads set status='validated' where id=$1",
    [upload.id],
  );
  await denied(() =>
    as("authenticated", ids.pending, insert, [ids.pending, upload.path]),
  );
  const {
    rows: [paper],
  } = await as("authenticated", ids.alice, insert, [ids.alice, upload.path]);
  await denied(() =>
    as("authenticated", ids.alice, insert, [ids.alice, upload.path]),
  );
  await as(
    "authenticated",
    ids.alice,
    "delete from public.submissions where id=$1",
    [paper.id],
  );
  const queue = await as(
    "service_role",
    null,
    "select path from public.file_deletions where path=$1",
    [upload.path],
  );
  assert.equal(queue.rows.length, 1);
  await denied(() =>
    as(
      "authenticated",
      ids.revoked,
      "select * from public.reserve_note_upload(100)",
    ),
  );
  await denied(() =>
    as(
      "authenticated",
      ids.alice,
      "select * from public.reserve_note_upload(20971521)",
    ),
  );
});

test("storage policies block direct public/private writes even with a permissive unrelated policy", async () => {
  for (const role of ["anon", "authenticated"])
    for (const bucket of ["notes", "pending-notes"]) {
      await denied(() =>
        as(
          role,
          ids.alice,
          "insert into storage.objects(bucket_id,name) values($1,$2)",
          [bucket, `${ids.bob}/overwrite.pdf`],
        ),
      );
    }
  await as(
    "service_role",
    null,
    "insert into storage.objects(bucket_id,name) values('notes','server-validated.pdf')",
  );
  const listed = await as(
    "authenticated",
    ids.alice,
    "select * from storage.objects where bucket_id='notes'",
  );
  assert.equal(listed.rows.length, 0);
});

test("chronological pagination is applied after contributor filtering", async () => {
  await db.query("delete from public.submissions");
  for (let i = 0; i < 24; i++)
    await as(
      "authenticated",
      i % 2 ? ids.alice : ids.pending,
      "insert into public.submissions(contributor_id,title,authors,description) values($1,$2,'Author','Notes')",
      [i % 2 ? ids.alice : ids.pending, `Paper ${i}`],
    );
  const first = await as(
    "anon",
    null,
    "select id,title from public.submissions where contributor_id=$1 order by created_at desc,id desc limit 11 offset 0",
    [ids.alice],
  );
  const next = await as(
    "anon",
    null,
    "select id,title from public.submissions where contributor_id=$1 order by created_at desc,id desc limit 11 offset 10",
    [ids.alice],
  );
  assert.equal(first.rows.length, 11);
  assert.equal(next.rows.length, 2);
  assert.equal(
    new Set([...first.rows.slice(0, 10), ...next.rows].map((r) => r.id)).size,
    12,
  );
  // Inserts can share a timestamp; UUID breaks ties rather than insertion order.
  assert.ok(first.rows.every(row => Number(row.title.split(" ")[1]) % 2 === 1));
});

test("arXiv requests are coordinated and restricted to active contributors", async () => {
  await denied(() =>
    as("authenticated", ids.outsider, "select public.claim_arxiv_lookup()"),
  );
  const first = await as(
    "authenticated",
    ids.alice,
    "select public.claim_arxiv_lookup() allowed",
  );
  assert.equal(first.rows[0].allowed, true);
  const second = await as(
    "authenticated",
    ids.pending,
    "select public.claim_arxiv_lookup() allowed",
  );
  assert.equal(second.rows[0].allowed, false);
});

test("other members, admins and unverified accounts cannot delete a submission or queue its PDF for cleanup", async () => {
  const { rows: [upload] } = await as("authenticated", ids.alice, "select * from public.reserve_note_upload(100)");
  await as("service_role", null, "update public.note_uploads set status='validated' where id=$1", [upload.id]);
  const { rows: [paper] } = await as("authenticated", ids.alice,
    "insert into public.submissions(contributor_id,title,authors,description,pdf_path) values($1,'Owned paper','Author','Notes',$2) returning id", [ids.alice, upload.path]);
  for (const id of [ids.admin, ids.pending, ids.bob, ids.revoked, ids.unverified, ids.outsider]) {
    const result = await as("authenticated", id, "delete from public.submissions where id=$1 returning id", [paper.id]);
    assert.equal(result.rows.length, 0);
  }
  await denied(() => as("anon", null, "delete from public.submissions where id=$1", [paper.id]));
  assert.equal((await as("anon", null, "select id from public.submissions where id=$1", [paper.id])).rows.length, 1);
  assert.equal((await db.query("select path from public.file_deletions where path=$1", [upload.path])).rows.length, 0);
  const removed = await as("authenticated", ids.alice, "delete from public.submissions where id=$1 returning id", [paper.id]);
  assert.equal(removed.rows.length, 1);
  assert.equal((await db.query("select path from public.file_deletions where path=$1", [upload.path])).rows.length, 1);
});
test("a broad permissive delete policy cannot override ownership; admins can delete their own submissions", async () => {
  await db.exec("create policy temporary_broad_delete on public.submissions for delete to authenticated using (true)");
  try {
    const insert = "insert into public.submissions(contributor_id,title,authors,description) values($1,'Owned','Author','Notes') returning id";
    const { rows: [other] } = await as("authenticated", ids.alice, insert, [ids.alice]);
    const blocked = await as("authenticated", ids.admin, "delete from public.submissions where id=$1 returning id", [other.id]);
    assert.equal(blocked.rows.length, 0);
    const { rows: [own] } = await as("authenticated", ids.admin, insert, [ids.admin]);
    const removed = await as("authenticated", ids.admin, "delete from public.submissions where id=$1 returning id", [own.id]);
    assert.equal(removed.rows.length, 1);
  } finally { await db.exec("drop policy temporary_broad_delete on public.submissions"); }
  await db.exec(await readFile(new URL("../supabase/migrations/202701010001_owner_only_submission_deletion.sql", import.meta.url), "utf8"));
});
