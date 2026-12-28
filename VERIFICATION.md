# Verification record

Local checks performed on 2026-12-28 using Node 24, pnpm 12.30.1, and the existing Chrome installation.

## Passed locally

- TypeScript route generation/type checking, ESLint without warnings, and the Next.js production build.
- 17 Node tests. The database suite applies the real migration to PGlite (PostgreSQL compiled to WebAssembly), with synthetic Auth/Storage schemas and roles. It checks public-column privacy, verified/active membership, nonmember denial, ownership, administrator deletion, revocation, email-bound onboarding, case-insensitive usernames, file attachment ownership/validation, storage policy restrictions, filtering/pagination, and coordinated arXiv requests.
- Service tests exercise the actual PDF publication and cleanup functions through an in-memory adapter: private validation before publication, ownership, preventing reuse, malformed PDFs, failed deletion and retry, retaining referenced notes, and removing abandoned uploads. These are not live Supabase Storage tests.
- Markdown rendering rejects raw HTML, image trackers, and unsafe link protocols while preserving line breaks and basic formatting.
- PDF tests check file metadata, actual structure, sizes, and readable pages. Input tests cover arXiv variants/versioning, fixed-host fetches, failure cases, manual paper URLs, pagination, usernames, and origin checks.
- A live arXiv API request for `1706.03762v7` returned the correct title, authors, and versioned canonical abstract URL.
- Chrome: homepage returns 200; unauthenticated Submit/Admin redirect to sign-in; unauthenticated submission API returns 401; keyboard access; mobile widths 320, 390, and 768 CSS pixels; 200% text sizing without horizontal overflow; white background retained under a dark system preference; no page JavaScript errors.
- Chrome form check: a simulated arXiv API failure preserved the entered title/authors and left manual editing enabled. Screenshots of the actual form and Markdown components were reviewed at desktop and mobile sizes using synthetic content. The temporary verification route was removed afterward.

## Still requires connected services

- Apply the migration to an actual dedicated Supabase Free project and review its database/storage advisors.
- Verify Auth settings reject direct public signup; test actual invitation email delivery, token confirmation, cookies, magic links, and first-administrator onboarding. Local database tests cannot prove hosted Auth configuration.
- Exercise actual signed uploads, server downloads, public PDF publication, replacement/deletion, expired upload tokens, and failed cleanup recovery on Supabase Storage. Local policy tests cannot prove Storage's signed-token behavior.
- Exercise the populated feed and administration through real authenticated browser sessions, including another contributor and a revoked contributor.
- Deploy on Vercel, confirm the assigned URL and environment configuration, and rerun the complete invite/post/edit/delete/moderation flow there.

No real administrator invitation has been sent, no friends have been invited, and no live backend or Vercel deployment is claimed by these local results. The application needs project environment variables for its data and authentication features.
