# PROJECT_NOTES

These notes combine earlier conversation decisions with later implementation updates.
Items marked `UNSURE:` were not verified.

## 1. Project goal
- StayDesk: PG / hostel management for three roles (superadmin, admin = property manager, tenant).
- Current stack: Node.js 26 (native TS type stripping), TypeScript 5.6, Express 4, `node:sqlite` (file DB), Zod 4, JWT + bcryptjs, Vitest; frontend React 18 + Vite + Tailwind.
- Plan: move the frontend to a mobile app (Expo / React Native, main product) plus a separate web console for the SaaS owner; PostgreSQL comes last.

## 2. Decisions made
- PostgreSQL deferred (not available yet); SQLite file DB is the interim store, seeded with demo data - keeps the app runnable locally.
- Keep Express (no Fastify/NestJS swap) - the risk is in the data layer, and a framework swap adds churn.
- One Admin per property - matches what the server already enforces; the role matrix doc was changed to match.
- Auth: JWT access tokens (15 min) + rotating hashed refresh tokens with reuse detection - needed for mobile sessions.
- Tenant data scope always resolved server-side from the active stay - never trust token or browser ids.
- Checked-out tenants lose access immediately (sign-in and live sessions).
- Tenant payments: submit -> pending -> admin approve/reject; only `paid` rows count in totals.
- Tenant portal temp passwords are random and shown once; no fixed default password.
- Validation with Zod at the HTTP edge; Express routes hold no SQL (repository modules take `database` as first arg).
- Money: stored as REAL rupees for now; arithmetic goes through paise helpers - makes the later paise migration mechanical.
- Vendors (email/SMS/push/storage/payment gateway) deferred; local console/disk adapters behind interfaces.
- Legacy `/api` kept as an alias of `/api/v1` so the web client keeps working.
- Idempotency keys excluded from tenant creation - its response contains a one-time password.
- Offline mode is to be read-only; do not queue offline writes.
- Tenant self-signup requires a seven-day, single-use property invitation,
  email and manual identity verification, and admin approval assigning an
  available bed. Revocation blocks new applications only.
- Tenant/admin deletion requests go to a superadmin; app-level requests go to
  the SaaS provider. Requests are review-only until retention rules are defined.
- The SaaS operator has a separate identity provisioned by a secure server-side
  command. Google sign-in requires explicit account linking by a signed-in user.
- Keep the legacy web client for now; its retirement is a separate decision.
- Backup restore is deferred pending import and conflict rules.

## 3. Backend work done
- `apps/api/index.ts` - entry point: init DB, optional seed, listen, graceful shutdown.
- `apps/api/app.ts` - createApp(); `/api/v1` + `/api` router, static files, 404/error handlers.
- `apps/api/config.ts` - validated env config (token lifetimes, lockout, providers, seeding guard).
- `apps/api/db.ts`, `apps/api/migrations.ts` - schema, migrations, `public_id` UUIDs, `updated_at` triggers.
- `apps/api/auth.ts` - JWT, role, permission-flag and property-access middleware.
- `apps/api/refreshTokens.ts` - refresh sessions; endpoints `/auth/refresh`, `/auth/logout`, `/auth/logout-all`.
- `apps/api/rateLimit.ts` - failed-attempt lockout (sign-in, password change, signup).
- `apps/api/payments.ts` - tenant submit, admin review, admin record, receipt numbers.
- `apps/api/queries.ts` - all typed reads (paginated lists, summaries, ledger, backup data).
- `apps/api/properties.ts`, `admins.ts`, `rooms.ts`, `tenants.ts`, `operations.ts`, `users.ts` - write-side repositories/workflows.
- `apps/api/audit.ts` - audit-log reads; `GET /superadmin/audit-logs`.
- `apps/api/idempotency.ts`, `apps/api/http/idempotency.ts` - `Idempotency-Key` support on selected POSTs.
- `apps/api/http/*` - schemas, middleware, pagination (signed cursors, `updated_since`), request IDs, JSON logger, error handlers.
- `apps/api/routes/*.routes.ts` - one module per domain.
- `apps/api/clock.ts`, `apps/api/money.ts` - injectable time; paise helpers.
- `apps/api/adapters/*` - email/SMS/push/file-storage interfaces + local implementations; push sent on payment approve/reject.
- New endpoints this effort: change-password, tenant reset-password, tenant payment submit, property payment record, payment review, health/ready, audit logs.
- Permission flags enforced: `canDeleteRecords`, `canEditRentDeposit`, `canExportBackup`.
- Stay-request staff review, profile name/phone updates, and review-only tenant/admin account-deletion requests are implemented.
- Tenant applications (invitation → email verification → identity check → approval with bed) and the separate operator realm (`platform_operators`, `npm run operator:create`, `apps/saas-web`) are implemented; SMTP is required for applications and untested against a real server.
- `apps/api/test/helpers/server.ts` boots a real server for integration tests.
- `API.md` documents all endpoints; `apps/api/test/apiDocs.test.ts` fails if routes and doc drift.
- The SQLite database remains at `backend/data/staydesk.db` by default.

## 4. Other file changes
- `PHASES.md` - roadmap; phases 1-8b and 9a (mobile app) complete; 9b-9e (hardening, API gaps, SaaS web, monorepo split) and Phase 10 (PostgreSQL) open.
- `apps/mobile/` - Expo / React Native app for tenants, admins and super admins (see its README); consumes `/api/v1` unchanged.
- `packages/api-client/`, `packages/shared/` - shared mobile API endpoint functions, domain types and profile schema, linked through npm workspaces.
- `docs/DISCOVERY.md` - contract, schema and target model; progress notes updated.
- `ROLE_ACCESS_MATRIX.md` - multi-property section replaced by one-Admin-per-property decision.
- `README.md` - stack, backend layout, run commands, password handling.
- `.env.example` - lockout, proxy, token, provider and log settings.
- `package.json` - `typecheck` and `ci` scripts; `.github/workflows/ci.yml` runs `npm run ci`.
- `src/services/api.ts` - token refresh/retry wrapper, logout, change-password, payment submit/review, tenant reset-password.
- `src/context/AuthContext.tsx` - logout revokes the refresh token; handles session-expired event.
- `src/pages/tenant/TenantPortal.tsx` - real payment submission, pending/rejected states, mock tickets removed, roommate phone shown only when shared.
- `src/pages/admin/RentPaymentsView.tsx` - "To Verify" tab with approve/reject.
- `src/pages/admin/TenantsView.tsx` - Reset password action.
- `src/components/ProfileModal.tsx` - change-password form calls the real API.
- `src/components/TenantModal.tsx` - shows the one-time temporary password.
- `src/pages/SignIn.tsx` - forgot-password text now points to admin-assisted reset.

## 5. Known issues / incomplete items
- Tenant and superadmin self-signup are not connected in the legacy client.
- Dashboard "Check-in Requests" has no backend queue or table.
- App-level deletion requests to the SaaS provider are not implemented; tenant/admin requests are review-only.
- No emailed password reset and no Google sign-in.
- The mobile app has a Super Admin audit screen; the separate SaaS-owner console is not implemented.
- No backup import/restore; export only.
- SQLite file is not durable on ephemeral hosts; needs a persistent disk or Phase 10 PostgreSQL.
- Remaining issues in `API.md` section 6 include UTC date boundaries and validation gaps.
  Repeated/structured tenant `q`, missing-property room/expense/notice creation,
  and tenant receipt ID disclosure have been addressed.
- Lockout and idempotency are single-process; need shared storage with multiple instances.
- Admin governance endpoints (update, reset-access, delete) are in use. UNSURE: whether any related UI controls were removed.

## 6. Next steps (ordered)
- [ ] Fix the remaining `API.md` section 6 bugs and validation gaps.
- [x] Add stay-request staff endpoints plus an admin screen.
- [x] Add an admin "record payment" screen on the mobile app.
- [ ] Implement app-level deletion requests; tenant/admin review and profile name/phone updates are implemented.
- [ ] Wire tenant onboarding and the Check-in Requests queue (decide scope first).
- [ ] Decide tenant/superadmin signup policy, then implement or remove the screens.
- [ ] Super Admin audit-log screen; backup import/restore (decide need).
- [ ] Phase 9: monorepo (`apps/mobile`, `apps/saas-web`, `apps/api`, shared packages) with a shared API client.
- [ ] Phase 10: PostgreSQL migration (UUIDs, paise, RLS, partitioning, pg-boss) once available.
- [ ] Choose email, SMS, push, storage and payment-gateway vendors behind the existing adapters.

## 7. Conventions
- Node type stripping: erasable TypeScript only (no parameter properties, enums, namespaces); relative imports end in `.ts`.
- 2-space indent, single quotes; minimal comments (only when the reason is non-obvious).
- Routes contain no SQL; repositories take `database` first; no ORM.
- Read time only via `apps/api/clock.ts`; money math via `apps/api/money.ts`.
- Add Zod schemas in `apps/api/http/schemas.ts` or the shared package when applicable; keep the `{ error, code?, requestId? }` error shape.
- New routes must be documented in `API.md` (the drift test enforces this).
- Every behavior change needs a unit or integration test; `npm run ci` must pass.
- Keep legacy `/api` responses unchanged unless the change is additive.
- Sensitive values (temporary passwords) are returned once and never stored or logged.
- Do not add Postgres-specific code, vendor SDKs or job queues until their phase.
