# Registration-Number-Based Membership System

Full build: Next.js (App Router) + TypeScript + Tailwind + Supabase.

## Setup

1. `npm install`
2. Create a Supabase project. Run `supabase/migrations/001_schema.sql` against it
   (Supabase SQL editor, or `supabase db push` with the CLI).
3. Create a private Storage bucket named `member-documents`.
4. Copy `.env.example` to `.env.local` and fill in:
   - `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` — from your Supabase project settings
   - `SUPABASE_SERVICE_ROLE_KEY` — Supabase project settings → API (keep secret, server-only)
   - `SESSION_SECRET` — `openssl rand -base64 32`
5. Create your first admin: sign up a user in Supabase Auth, then insert a row
   into `admin_users` with that user's `id`.
6. `npm run dev`

## How the two "identity" systems work together

- **Admins** use real Supabase Auth (email/password), protected by
  `middleware.ts` for pages and `lib/adminAuth.ts` for API routes. RLS
  policies use an `is_admin()` helper so admins can also be granted direct
  DB access if you build additional tooling later.
- **Members** never get a Supabase Auth account. Registration-number access
  (`/membership-access` → `POST /api/membership-access`) validates the
  number server-side, checks status, rate-limits, and — only on success —
  issues a signed, httpOnly session cookie (`lib/session.ts`) containing the
  member's internal UUID. Every member-facing API route reads that cookie
  and scopes all Supabase queries to the UUID it contains. The registration
  number is never placed in a URL and never used again to fetch data after
  the initial lookup — this is the "do not query the DB directly from the
  client with the registration number" requirement from the spec.

## Feature checklist (against the spec)

- [x] Admin-only member creation; admin enters an *existing* registration number, stored verbatim
- [x] Registration number uniqueness enforced at the DB level (unique constraint) + friendly API error
- [x] Full member info fields, plus admin-defined custom fields (`member_field_definitions` / `member_field_values`, no code changes needed)
- [x] Admin search by registration number, name, email, phone, level, position, branch, status
- [x] `/membership-access` page + secure server-side validation flow with the exact required messages for not-found/inactive/suspended
- [x] Secure session (signed httpOnly cookie), not a URL param, not unrestricted client-side queries
- [x] Full member dashboard: Profile, Benefits, Items, Documents, Membership, Balance, Transactions, Withdraw, Top Up, Donate, Announcements
- [x] Member assets/items with image, description, reference #, dates, status, file, expiration
- [x] Member documents via private Supabase Storage + short-lived signed URLs, ownership-checked server-side
- [x] Position and benefits driven by membership level and/or direct assignment, reflected live on the dashboard
- [x] Account status (active/inactive/suspended/archived) gates dashboard access; data is preserved, never deleted, on deactivation
- [x] Admin member profile page aggregating everything (profile, level, position, benefits, assets, documents, balance, transactions, withdrawals, top-ups, donations, history)
- [x] Registration number is the internal UUID's alias, not the primary key; explicit audited "Change Registration Number" action with uniqueness re-check and full audit log; all related records stay attached because they FK to the UUID
- [x] CSV bulk import with preview ("N ready to import / N duplicates / N missing info") before confirming
- [x] Rate limiting + generic error messages + attempt logging on the access endpoint (`lib/rateLimit.ts`, `access_attempts` table); architecture leaves room for a second factor (PIN/OTP) later, as the spec allows for the demo
- [x] No public member directory that allows enumeration — `public_member_directory` view only exposes a safe column subset for rows explicitly marked visible
- [x] Admin-configurable dashboard visibility settings (`dashboard_visibility_settings`) so which sections members see can change without a code deploy

## PWA and web push

Apply migrations through `021_pwa_push_notifications.sql`, configure the VAPID variables in `.env.example`, and deploy over HTTPS. Members can opt in from Profile or the non-blocking onboarding card. Browser and operating-system permissions control delivery and sound.

## Notable implementation choices

- **CSV import and membership level/position/branch names**: the import
  endpoint inserts `first/last name, email, phone, status` directly. Level/
  Position/Branch columns in the CSV are names, not IDs — wire up a
  name→ID lookup against `membership_levels` / `positions` / `branches` in
  `app/api/admin/members/import/route.ts` once those lookup tables are
  populated for your organization (left as a straightforward extension
  point rather than guessing your naming conventions).
- **Second-factor auth**: the schema and access flow are built so adding a
  PIN or OTP step later only touches `app/api/membership-access/route.ts` —
  no schema changes needed beyond adding a `pin_hash` column to `members`.
