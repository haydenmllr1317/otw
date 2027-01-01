# Paper of the Week

An independent, public reading feed with invitation-only posting. Next.js, TypeScript, plain CSS, Supabase Auth/Postgres/Storage. It uses Space Grotesk, 17px body text, a white background, near-black text, and a narrow column; it has its own OTW identity and no cross-repository source imports.

## Current status

The application and migration are implemented locally. A Supabase project, real email delivery, and a Vercel deployment still need to be connected and tested. Without environment variables, the site displays an unavailable-feed message; it does not substitute invented papers. See [VERIFICATION.md](VERIFICATION.md) for checks and limitations.

## Local development

Use the existing Node 24 and Corepack environment. No Python environment, Docker, Supabase CLI, or global package installation is required.

```sh
cd /Users/haydenmiller/Desktop/Apps/otw
corepack pnpm install --frozen-lockfile
cp .env.example .env.local
# Fill in .env.local using your Supabase project settings.
corepack pnpm dev
```

Open http://127.0.0.1:3003. This port is independent of the personal site's port 3000. Keep `SITE_URL=http://127.0.0.1:3003` locally; use this hostname consistently because mutation requests check their origin. Do not replace an existing `.env.local` when updating the project.

```sh
corepack pnpm lint
corepack pnpm typecheck
corepack pnpm test
corepack pnpm build
corepack pnpm start
```

Stop the development server before starting production on the same port. Environment variables containing `NEXT_PUBLIC_` are included in the browser bundle; rebuild when changing them. The server-only key must never use that prefix. `.env.local`, build output, and Vercel account files are ignored by Git.

## Supabase setup

1. Create a dedicated **Free** Supabase project named `otw`. Use the region nearest the intended readers. Store the generated database password in your password manager, not Git or chat.
2. Run `supabase/migrations/202612270001_otw.sql` once in that project's SQL editor, or apply it with the connected Supabase tool. It creates the tables, policies, functions, and two storage buckets. This is an initial migration for an empty project, not an idempotent reset script.
3. In Auth settings, **disable new user signups**, keep email confirmation enabled, and disable anonymous sign-ins. Invite APIs remain available to the server. The checked-in `supabase/config.toml` records these settings but does not change the hosted dashboard automatically.
4. Set Auth's Site URL to the active application origin. Add exact redirect URLs such as `http://127.0.0.1:3003/auth/confirm` and, after deployment, `https://YOUR-PROJECT.vercel.app/auth/confirm`. Avoid wildcard preview-domain redirects. `SITE_URL` in the application must match the instance being used.
5. Configure the email templates below. New Free projects require a custom email sender before templates can be edited, so complete the SMTP setup in step 6 first. This is a current [Supabase email-template restriction](https://supabase.com/docs/guides/auth/auth-email-templates); no paid upgrade is needed when a suitable existing SMTP sender is configured.

   Configure the **Invite user** email template with a link to:

   ```html
   <a href="{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=invite">Accept invitation</a>
   ```

   Configure the **Magic Link** template with:

   ```html
   <a href="{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=magiclink">Sign in</a>
   ```

   The app always supplies `/auth/confirm` as `redirectTo`. The callback supports both these token-hash templates and Supabase’s default fragment-based email links. It requires a confirmation click before establishing the session, removes credentials from browser history, and then opens onboarding. Use these direct token-hash templates to avoid consuming a one-time link through email scanners and to allow confirmation in a different browser from the one that requested sign-in. The default ConfirmationURL route may consume the token before the user reaches this page. Disable email-provider link tracking, which can rewrite authentication links.
6. Configure email delivery. Supabase's built-in email service is restricted to project-team addresses and is not sufficient for inviting arbitrary friends. Supply an existing suitable SMTP service in Supabase's Auth settings before inviting friends; verify its current free allowance. No paid provider or domain is provisioned by this project. See [Supabase SMTP guidance](https://supabase.com/docs/guides/auth/auth-smtp).
7. Copy the project URL and publishable key to `.env.local`. Put the server-only secret/service-role key in `SUPABASE_SERVICE_ROLE_KEY`. Never expose that value in screenshots, chat, browser code, or Git. `MAX_PDF_MB` defaults to 20 and may be lowered. `ARXIV_CONTACT` is optional descriptive contact information for arXiv requests, not a credential.

## First administrator

After applying the migration and configuring Auth and email delivery:

```sh
corepack pnpm bootstrap-admin your-email@example.com
```

Use your own verified email address in place of the example. Open the invitation with the local server running, then choose a username and discipline. The bootstrap procedure requires the server key and stops once an administrator profile exists. Roles cannot be granted through public registration, profile updates, or user-editable Auth metadata.

After onboarding, the Admin text link provides invitations, contributor status/revocation, pending invitations, and a file-cleanup action. Contributors, including administrators, can edit/delete only their own papers. Revocation takes effect at the database boundary, including for an already-issued session. Revocation preserves previously published papers and their public notes.

If email sending fails, fix SMTP and retry the invitation. Pending invitation records retain a private delivery error. If delivery succeeds but binding fails, use the Supabase dashboard to inspect that invitation and the matching Auth user, then run `bind_invitation` with those exact IDs as the project administrator; it checks the email match. Do not delete existing users as a recovery shortcut. Never run the bootstrap against somebody else's email.

## Implementation and security

- Server Components read only the current feed page, with contributor filtering applied before pagination. Eleven rows provide ten entries plus a next-page indicator. Ordering is stable by creation time and ID. PDF bytes are never fetched by the feed.
- Public profile reads grant only ID, username, discipline, and creation time. There is no profile email column. Invitations and Auth records remain private. A database index enforces case-insensitive username uniqueness.
- Verified Auth users need an administrator-created, email-bound invitation before onboarding. Database policies independently enforce active membership and ownership for edits and deletions. The server checks mutation origins and validates input; direct database calls remain subject to policies and constraints.
- Markdown supports line breaks and basic formatting. Raw HTML and images are disabled; unsafe link protocols are filtered. Uploaded PDF notes are public, as are papers; do not upload private documents.
- Metadata retrieval requests only the fixed arXiv API host, rejects redirects/oversized responses, preserves version identifiers, and leaves manual fields intact on failure. A database gate coordinates requests at three-second intervals across instances. Results can be cached for one day. Other article URLs use validated, bounded public HTML retrieval.
- Notes upload directly to a **private** staging bucket using an authorized, path-specific signed token. The server reads and checks size, signature, and PDF structure before publishing to the public bucket. UUID paths and disabled upserts prevent file overwrites. Parsing is format validation, not malware scanning. Signed upload tokens last two hours under the current [Supabase API](https://supabase.com/docs/reference/javascript/storage-from-createsigneduploadurl).
- Direct upload avoids routing a 20 MB request through Vercel's standard 4.5 MB function payload limit. See [Vercel function limits](https://vercel.com/docs/functions/limitations). The browser sends only JSON metadata to Next.js; server validation downloads the staged file from Storage.
- Replaced/deleted files enter a durable database cleanup queue in the same transaction as the content change. Mutations attempt cleanup immediately. Failed cleanup stays queued for retry. Unattached uploads older than 24 hours are eligible for cleanup; attached files remain protected. An admin can use the cleanup action or run:

  ```sh
  corepack pnpm cleanup
  ```

  No scheduled service or paid cron is added. Run cleanup periodically if uploads are abandoned or the site is inactive. Public downloads and caches cannot be recalled after publication; deleting a submission removes the origin file once cleanup succeeds.

Raising the upload limit above 20 MB requires coordinated changes to the SQL constraint, buckets, application validation, and hosting limits; changing the environment variable alone intentionally cannot do that. Keep service credentials out of preview deployments by default.

## Deployment

This directory is its own Git repository, not part of the personal-site workspace. It is deployable at the repository root; no monorepo Root Directory setting is needed.

1. Create an empty GitHub repository under your account, choose source visibility, and add its URL as this repository's `origin`. Push `main`. Do not include `.env.local`.
2. Import that repository into a free Vercel Hobby project. Choose project name `otw` if available, otherwise an available close alternative. No URL is reserved until Vercel confirms it. Framework: Next.js; runtime: Node 24; install: `corepack pnpm install --frozen-lockfile`; build: `corepack pnpm build`. Use the repository root.
3. Set the environment variables from `.env.example` for the intended environment. `SITE_URL` must be the exact assigned production origin. Do not attach arbitrary branch previews to the live Supabase project. Use an isolated project for previews, or leave them unconfigured.
4. Add the production callback in Supabase Auth, update its Site URL, redeploy if environment values changed, and test the production flow.
5. Before sharing, exercise: invited email → verification → unique username → create/edit/delete paper; arbitrary uninvited email rejection; arXiv lookup and manual fallback; valid/invalid PDF upload; public PDF opening; owner-only deletion (including administrators) and revocation; filtered second page; keyboard and mobile access.

Alternatively deploy from this directory with the Vercel CLI after authenticating your own account (`corepack pnpm dlx vercel login`, then `corepack pnpm dlx vercel`). Review the preview before deploying production with `corepack pnpm dlx vercel --prod`. CLI authentication is interactive; secrets must not be passed as shell arguments. A remote repository and a deployed URL have not been created yet.

## Linking and portability

Once Vercel assigns the final URL, replace the personal homepage's plain `paper of the week` text with an ordinary link to that URL. Friends can use the same independent URL from their websites. No shared login, source import, iframe, or personal-site backend is needed. The personal website has deliberately not been linked to a speculative address.

```html
<a href="https://YOUR-PROJECT.vercel.app">paper of the week</a>
```

The content uses plain text/Markdown, ordinary URLs, timestamps, and PDF files. Keep migrations and the lockfile in Git. Back up Postgres records and actual Storage objects together outside Git; a database export includes file paths, not PDF bytes. Preserve UUID paths when restoring into a new project, and treat private invitation/Auth exports as private data. Supabase Auth migration and account recovery require separate provider-aware handling; copying public profile rows is not an account backup.

## Navigation
The public feed header has only Submit. Submit prompts sign-in when needed and returns to the submission form after verification/onboarding. The existing administrator route remains available directly at `/admin`. Public feed and PDF access are unchanged.

## Entry controls

Owners can right-click an entry (or press and hold on touchscreens) to open Edit and Delete. Administrators can delete only their own entries. Keyboard users can focus an entry and press Shift+F10; Escape closes the menu. Deletion still requires confirmation. The contributor filter is a native select styled as small, underlined text. Admin is available at `/admin`.

Verified, active administrators can right-click anywhere to open **Invite someone**, which leads to the existing invitation form. Right-clicking posts shows only their Edit/Delete actions; the invitation shortcut is available outside posts. Access is determined by the per-app database role, never a username or email check.

## OTW visual identity and atomic emblem
The visible masthead is OTW in Space Grotesk, with Paper of the Week retained in metadata and its accessible link name. Header and feed share the left edge. Only the monochromatic atom emblem animates. Configurations, minimum-distance assignment, continuous-path validation, sequencing, and SVG rendering are separate modules under src/lib/atoms and src/components. The matching and collision-checking algorithms are adapted locally from the personal site's atom implementation; there is no cross-repository runtime dependency.

The Bloch sphere and bank each contain 62 persistent atoms. Each holds for 3.5 seconds and rearranges over 2 seconds, for an 11-second loop. All motion is checked analytically for minimum pairwise separation over the complete interpolation interval (including stationary atoms), with smooth acceleration/deceleration. Return motion reverses the validated paths, preserving identity at loop closure. No opacity animation or spawning is used. Playback pauses offscreen or in a hidden tab; reduced motion displays the initial sphere.

To add a discipline, append an equal-count configuration in configurations.ts. The generic sequence tours configurations forward and back along validated paths; unsafe plans fail explicitly. Geometry changes require rerunning tests. No database objects or contributor workflows are changed by this identity update.

Local development navigation redirects localhost/127.0.0.1 aliases to the hostname configured in SITE_URL, so sign-in cookies and callback origins remain consistent. A development-only script runs before hydration, preserving the path, query and fragment. Only the same configured protocol and port are accepted; production and cross-origin POST protections remain strict.

On the feed, selecting a contributor whose discipline starts with Quantum shows the fixed Bloch sphere. Banking/Bank/Finance selects the fixed bank. All Topics retains the complete configured emblem cycle (including the banking preset for the future contributor). Topics without a defined icon retain that default cycle. This uses existing contributor/filter data and requires no database changes.

Browser session refresh now runs on every page, including feeds. Confirmation and upload pages share the same persistent browser client, with URL-token handling reserved for the explicit confirmation page. Already signed-in members visiting /sign-in go straight to /submit; no new email is requested. Existing server-side user verification, cookie refresh, and database membership checks remain in force. Local SDK tests cover persistent cookie options, restoring a session in a new client, and refreshing an expired access token. Private browsing, deleted cookies, revoked sessions, and mail-app embedded browsers can still require a new sign-in; this does not establish a new Supabase session lifetime policy.

The URL field accepts both arXiv inputs and general article URLs. Retrieve details routes arXiv to its existing API; other pages use Cheerio to extract title/author metadata from Open Graph, citation tags, JSON-LD and HTML fallbacks. Missing fields remain editable. General fetching validates every destination and redirect, rejects private/reserved IPs, pins the validated IP, sends no credentials, and limits HTML to 1 MiB, three redirects, and ten seconds. No paid scraper, browser automation service, or new database migration is needed. The existing claim_arxiv_lookup throttle is reused for both paths. Publisher blocks and unavailable metadata fall back to manual entry.

OTW invitations now detect existing shared Auth accounts and send a sign-in email with account creation disabled. New accounts still receive an invitation. Both paths bind only an administrator-created OTW invitation, preserve revoked status, and report email delivery failures.

Apply `supabase/migrations/202701010001_owner_only_submission_deletion.sql` in the shared Supabase SQL Editor to enforce owner-only deletion. The migration removes the administrator exception and adds a restrictive ownership policy alongside the owner policy. The API and menu enforce the same rule. Owner deletions still queue attached PDF cleanup. Public reading remains available. This is safe to rerun and does not delete submissions. Database operators and service-role credentials remain privileged; signed-in app administrators never receive those credentials.
