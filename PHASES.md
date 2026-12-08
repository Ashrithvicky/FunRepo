# Backend Development Phases

PostgreSQL is intentionally excluded from the current development phases. The
application continues to use the existing SQLite file and generated development
data until PostgreSQL is available and explicitly approved.
Completed-phase path references describe their original layout; the API source
now lives under `apps/api/` and the SQLite data remains under `backend/data/`.

## Phases Completed

### Phase 1: Repository and API discovery

- Mapped the current client surfaces, roles, authorization behavior, SQLite
  schema, and legacy HTTP contract in `docs/DISCOVERY.md`.
- Compared the existing role/access matrix with current backend behavior and
  recorded compatibility gaps.

### Phase 2: File-backed development foundation

- Configured the API to use the existing SQLite database file, with an
  environment-configurable path.
- Added validated environment configuration, removed the JWT secret fallback,
  and restricted demo seeding to non-production environments.
- Created the local ignored development database from the existing seed data;
  it contains generated demo records, not recovered production data.

### Phase 3: Core SQLite repository and query foundation

- Added tested repository queries for rooms/beds, rent reminders, financial
  summaries, date-range bed availability, tenant ledgers, property complaints,
  payment lists, and expense lists.
- Added supporting SQLite indexes and checked representative query plans.
- Kept the existing Express routes and response contract in place.

### Phase 4: Tenant self-service read queries

- Moved tenant stay/profile, roommates, payment history, own complaints, and
  stay-request reads into the SQLite repository layer.
- Preserved authenticated-user scoping and legacy response shapes.
- Added repository tests and verified the tenant routes against the generated
  SQLite file database.
- Consolidated backend source, tests, and SQLite runtime data under `backend/`;
  updated root scripts and TypeScript configuration to use the new paths.

### Phase 5: Reliable write workflows and request validation

- Tenant creation validates input and atomically creates the optional user,
  tenant record, and occupied-bed status in SQLite. Tenant checkout/restore and
  room creation/deletion are transactional; room deletion preserves historical
  tenant records.
- Property creation/update and admin assignment, admin creation/update,
  suspension, removal, signup resubmission, and signup approval/rejection now
  validate requests and use SQLite transactions for multi-row workflows.
- Sharing-rate updates use the shared transaction helper and reject duplicate
  capacities. Admin status/password inputs, property fields, permissions,
  signup data, approval assignments, and reviewer notes are validated.
- Added/retained request validation for tenant create/update, room create,
  checkout date, expense create, complaint status, notice create, and tenant
  complaint/request writes. Validation accepts the tenant form's existing
  snake_case emergency-contact fields.
- Automated backend tests pass (24 total), including admin reassignment and
  transaction rollback coverage. TypeScript checking passes, and the
  client production build passes. Isolated API smoke tests covered valid and
  invalid writes plus injected failures proving rollback for property
  assignment/creation, admin update, and signup approval.

### Phase 6: Complete legacy API coverage on SQLite — completed

- Extracted read-only route data access into typed SQLite repository queries,
  including sign-in/auth context, tenant profile and ledger, property catalogs,
  sharing rents, tenant directories, payments/receipts, notices, admin roster,
  signup review queue, and backup export datasets.
- Preserved role/property scoping, filters, ordering, response fields, and
  backup export worksheet data. Remaining inline `SELECT` statements are
  write-workflow validation, authorization, or mutation precondition checks.
- Backend tests pass (29 total), `npx tsc --noEmit` passes, and
  `npm run build:client` passes. PostgreSQL remains deferred.

### Phase 7: Authorization and governance hardening — completed

- Tenant scope is resolved server-side from the active stay on every request.
  Tenants can no longer read staff-only property data (tenant directory,
  payments, expenses, reminders, financial summary, complaints, rooms/beds);
  they may read their property's notices and only their own receipts.
- Checked-out tenants lose access immediately (sign-in and existing sessions);
  restoring the stay restores access. Tenant complaint/request creation requires
  an active stay and a non-archived property. Multi-stay users resolve to their
  active stay instead of an arbitrary row.
- Admin permission flags are now enforced: `canDeleteRecords` (rooms, expenses,
  notices), `canEditRentDeposit` (changing a tenant's rent/deposit), and
  `canExportBackup`. Superadmin always passes.
- Roommate phone numbers are returned only when that tenant opted in to contact
  sharing; the fabricated fallback number was removed.
- The fixed default tenant password was replaced by a random one-time
  temporary password shown to the admin at check-in (new accounts only).
- Numeric path IDs and `period` query values are validated (400 on bad input).
- Superadmin support access to tenant-level data, complaint status changes,
  and backup exports are written to the audit log.
- Role-matrix decision: one Admin per property is the enforced governance
  model; `ROLE_ACCESS_MATRIX.md` was updated to match.
- Tenant portal no longer shows fabricated sample tickets/requests.
- Backend tests pass (30 total), `npx tsc --noEmit` and the client build pass,
  and an isolated 30-check API smoke test covered role isolation, receipt
  ownership, permission enforcement, checkout revocation, and the temporary
  password flow.
- Former follow-ups (sign-in rate limiting, password flows, tenant payment
  submission) were completed with Phase 8 below.

### Phase 8: API structure and operational readiness — completed

- Split the 2,300-line `backend/index.ts` into `app.ts` (createApp), `http/`
  (schemas, middleware, error handlers) and per-domain `routes/*.routes.ts`
  modules; `index.ts` is now a small entry point. Routes, payloads, status codes
  and authorization rules are unchanged.
- Operational readiness: JSON 404 for unknown `/api` paths, JSON 400/413 for
  malformed or oversized bodies, a generic 500 that hides internals, async-safe
  backup export, `GET /api/health/ready` database check, graceful SIGINT/SIGTERM
  shutdown, and a startup guard that refuses demo seeding in production.
- Sign-in protection: failed-attempt lockout per account+IP (429 with
  `Retry-After`), throttled password changes and admin signups; thresholds are
  configurable (`AUTH_MAX_FAILED_ATTEMPTS`, `AUTH_LOCKOUT_MINUTES`,
  `TRUST_PROXY`). The throttle is in-process memory, which suits the interim
  single-instance runtime.
- Password flows: authenticated change-password (signs out other sessions),
  staff-initiated tenant password reset with a one-time temporary password, and
  the existing Super Admin admin reset. The profile screen's password form,
  which only pretended to succeed, now calls the real API. Emailed self-service
  reset codes require an email provider and are deferred to Phase 9.
- Real tenant payment flow: tenants submit a payment (amount, UTR reference);
  it stays `pending` and is excluded from every rent total until an admin
  approves it (receipt number issued) or rejects it. Admins can also record a
  verified payment directly. The admin Rent & Payments screen has a "To Verify"
  tab and the tenant portal shows pending/rejected states.
- Tests: 53 passing (unit tests plus a 12-test black-box API integration suite
  that boots the server on a temporary seeded database). `npx tsc --noEmit`
  and the client build pass.

### Phase 8b: Mobile-ready API foundations (database-independent) — completed

- Repository boundary: route handlers and `auth.ts` contain no SQL; all data
  access lives in repository/domain modules that take the database as an
  argument (so the PostgreSQL phase replaces one layer). Time is read only
  through an injectable clock (`backend/clock.ts`).
- Versioned API: everything is served at `/api/v1` with `/api` kept as a
  compatible alias. Every response carries `X-Request-Id`; errors include
  `requestId`; one structured JSON log line per request (no bodies or tokens).
- Sessions: short-lived access tokens, rotating hashed refresh tokens with
  reuse detection, `/auth/refresh`, `/auth/logout`, `/auth/logout-all`; the web
  client refreshes and retries transparently.
- Idempotency keys (`Idempotency-Key`) on payment submission/recording, expense,
  notice, complaint and stay-request creation; tenant creation is deliberately
  excluded because its response contains a one-time password.
- Cursor pagination and `updated_since` delta fetch on tenants, payments,
  expenses and complaints (signed, endpoint-bound cursors); responses without
  these parameters are unchanged. Superadmin audit-log viewer endpoint.
- Every main entity exposes a read-only UUID `public_id` and an `updated_at`
  maintained by database triggers; routes still take integer ids.
- Money arithmetic goes through `backend/money.ts` (integer-paise edge layer)
  and inputs allow at most two decimals; storage remains rupees until Phase 9.
- Local-first vendor adapters (`backend/adapters/`: email, SMS, push, file
  storage with signed URLs) with console/local-disk implementations; no vendor
  is integrated. Payment approval/rejection sends a push through the adapter.
- `npm run ci` (typecheck + tests + client build) and a GitHub Actions workflow.
- `API.md` documents every endpoint and a test fails if a route is undocumented.
- Tests: 122+ passing, including integration suites for platform, pagination
  and tokens.

### Phase 9a: Expo / React Native mobile app (`apps/mobile`) — completed

- New Expo SDK 58 + TypeScript app replacing the React/Vite client for all three
  roles, consuming the existing `/api/v1` contract unchanged (no backend edits).
  The backend stays at the repo root for now; the monorepo split is Phase 9e.
- Foundation: typed API client with refresh-token rotation and transparent
  retry, secure token storage, `Idempotency-Key` on idempotent POSTs, Expo
  Router role-guarded navigation (`Stack.Protected`), TanStack Query, shared UI
  kit, bottom-sheet forms with inline validation, toasts, pull-to-refresh,
  skeleton/empty/error states.
- Tenant: dues dashboard, UPI/bank pay flow with UTR submission and pending /
  rejected states, payment history and receipts, tickets, stay requests,
  notices, roommates, account (change password, sign out / all devices).
- Admin: dashboard summary, tenants (search, add with one-time temporary
  password, edit, checkout/restore, reset password), rent (verify
  approve/reject, record payment), rooms & beds, WhatsApp reminders, expenses,
  tickets, notices, Excel backup export/share, permission-flag and
  archived-property awareness.
- Super Admin: property switcher, portfolio (create/edit/archive/restore,
  sharing-type rents), property admins (appoint, edit, suspend, reset access,
  remove), admin sign-up requests, audit log.
- Checked end-to-end in the web preview against a seeded API (sign-in, session
  restore, tenant payment submit -> admin approve -> totals update). `tsc`,
  `expo lint` and the 130-test root suite pass.

## Phases Yet To Be Developed

### Phase 9b: Mobile hardening and release — mostly implemented

- Implemented: read-only **offline access**. Each account's successful query
  results are saved on the device (AsyncStorage, per-account key, 7-day limit,
  1.5 MB cap), restored at start-up, shown with an offline banner, and wiped on
  sign-out. No writes are queued. Not implemented: delta sync (the API has no
  tombstones) and encryption of the saved snapshot beyond the app sandbox.
- Implemented: **push notifications**. `POST/DELETE /auth/push-token`, an Expo
  push provider (`PUSH_PROVIDER=expo`), pushes for payment and stay-request
  reviews, in-app opt-in/out, and deep links from notifications. Delivery was
  not tested on a device: Android needs Firebase (`google-services.json`) and an
  EAS project ID, neither of which is configured, so the app reports that
  notifications are not configured for this build.
- Implemented: native **date pickers** (Android/iOS; text entry on web) in
  check-in, checkout, expenses, payments, stay requests and applications; the
  existing month stepper is kept for billing months.
- Implemented: **biometric/screen-lock re-lock** (opt-in, relocks after 30 s in
  the background), **dark mode** following the device setting at app start, and
  **localization** (English and Hindi for navigation, sign-in, lock and
  settings; other screens remain English).
- Implemented: automated tests for the cache, locale, lock policy and deep-link
  validation (Vitest) and **Maestro** E2E flows in `apps/mobile/.maestro`
  (written, not run: they need a device or emulator). Component tests with
  React Native Testing Library are not set up.
- Implemented: accessibility pass (44 px touch targets, heading roles, field
  hints/errors announced, higher-contrast secondary text). A screen-reader
  audit on a real device is still needed.
- Implemented: a debug-signed **test APK** (arm64, ~34 MB, `StayDesk-test.apk`)
  built from a short `C:\sd` path with CMake output redirected to `C:\b`. It
  points at `http://10.142.227.110:5000/api/v1` (this PC's Wi-Fi address) with
  cleartext HTTP allowed, so it only works on the same network with the API
  running. It has not been installed or run on a device here.
- Open: EAS build profiles, final brand assets and store listings (see
  `PLAY_STORE_LISTING_DRAFT.md`, `RELEASE_CHECKLIST.md`), iOS builds, release
  signing (the test APK uses the debug key), and real-device layout review.

### Phase 9c: API gaps surfaced by the mobile app — mostly implemented

- Implemented: staff can list, approve or reject tenant stay requests and add
  `admin_remark`; decisions do not change occupancy.
- Implemented: profile name and phone edits (`PUT /auth/profile`) and a tenant
  ledger screen (past rent is an estimate based on the current rent).
  Email changes require a verified-email workflow and remain unavailable.
- Implemented: tenants/admins can submit account-deletion requests and Super
  Admins review them; Super Admins can send app-level requests that the SaaS
  operator reviews. Reviews record a decision only; automatic deletion awaits
  retention rules.
- Tenant self-signup (implemented, needs SMTP to go live): a seven-day,
  single-use, revocable property invitation code; email verification; manual
  identity verification by staff; and approval that atomically creates the
  account and tenant record and assigns a vacant bed. Revocation blocks new
  applications only. Public endpoints return 503 until `EMAIL_PROVIDER=smtp`
  is configured; delivery has not been tested against a real SMTP server.
  Approval never links to an existing account by email.
- Implemented: emailed password reset (8-digit code, 30 minutes, five
  attempts, signs out all sessions); also needs SMTP.
- Implemented: separate SaaS operator identity (own table, token key and
  audience) with the `npm run operator:create` bootstrap command.
- API fixes implemented: repeated/structured `q` returns 400, missing-property
  creation returns 404 for superadmins, receipt IDs of other tenants are
  concealed, money inputs reject hex/exponent/over-precise values, WhatsApp
  numbers get `91` only when 10 digits, idempotency no longer caches
  non-success responses, and backup export rejects a malformed `propertyId`
  with 400. Still open in `API.md` §6: UTC date boundaries, status-code and
  message inconsistencies, full-replacement `PUT`s and derived `updated_at`.
- Backup restore is deferred until import and conflict rules are specified.

### Phase 9d: SaaS web console (`apps/saas-web`) — partly implemented

- Implemented: operator sign-in, portfolio overview and app-deletion review in
  `apps/saas-web` (`npm run dev:saas`, `npm run build:saas`). The token is held
  in memory only. Deeper analytics, admin governance and audit exploration for
  operators remain open.
- Not implemented (deferred by decision): Google sign-in for all roles. It
  needs configured OAuth clients and explicit linking by a signed-in account;
  never link by email.

### Phase 9e: Monorepo restructure — mostly complete

- API source and tests live in `apps/api`; the existing database remains at
  `backend/data/`. Mobile endpoint functions, domain types and validation
  (profile, password, email and tenant-application rules) are shared through
  `packages/api-client` and `packages/shared` (npm workspaces).
  `apps/saas-web` reuses the root install.
- Open: share the remaining request schemas. Retiring the legacy `src/`
  React/Vite client is on hold pending a separate decision.

### Phase 10: PostgreSQL migration and production architecture — deferred

- Only after PostgreSQL is available: define migrations, migrate SQLite data,
  reconcile rupees to integer paise, and implement UUIDs, organization
  boundaries, row-level security, and required partitioning.
- Implement the target versioned API and PostgreSQL production architecture,
  refresh-token lifecycle, idempotency, synchronization, files, notifications,
  and background jobs as approved.
- Validate migration reconciliation, security boundaries, performance, and
  production deployment before replacing the interim SQLite runtime.
