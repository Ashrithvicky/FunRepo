# StayDesk API Reference

Derived from the code in `apps/api/` (routes, `http/*`, `auth.ts`, `config.ts`, repository modules). Where code is ambiguous or inconsistent this document says what the code **does**, not what it should do. Endpoint headings are written **without** the `/api/v1` prefix (e.g. `POST /auth/sign-in`); `apps/api/test/apiDocs.test.ts` keeps the headings in sync with the route registrations.

Conventions used below:

- **[A]** = standard authentication failures of `authenticateToken` (see §2.2). Every endpoint marked "any authenticated" or "roles: …" can return them.
- **[R]** = role failure: `403 { "error": "Insufficient permissions for this resource" }`.
- **[ID]** = `400 { "error": "Invalid identifier" }` when `:id` / `:propertyId` is not a positive integer (see §3.5). Evaluated **before** authentication.
- **PA-read / PA-write** = `verifyPropertyAccess` in read / write mode (see §2.5).
- "Staff" = roles `superadmin` and `admin` (`staffOnly`).
- Money values are rupees (JSON numbers).

---

## 1. Overview

### 1.1 Base URLs and headers

| Item | Behaviour |
|---|---|
| `/api/v1` | Canonical base. Responses carry `X-API-Version: 1`. |
| `/api` | Legacy alias: the **same router** mounted a second time, identical behaviour, but **no** `X-API-Version` header. |
| `X-Request-Id` (request) | Accepted if it matches `^[A-Za-z0-9._-]{1,64}$`; otherwise a UUID is generated. |
| `X-Request-Id` (response) | Always set (echo or generated). |
| Content type | JSON in and out (`express.json`, body limit **100 kb**). Bodies with another content type are not parsed: `req.body` is `{}` and validation errors follow. Exception: `GET /backup/export` returns an `.xlsx` binary. |
| CORS | `cors({ origin: CORS_ORIGINS })` (comma separated list, default `http://localhost:5173`). |
| Static files | If a `dist/` directory exists in the working directory, it is served and non-`/api/` GETs fall back to `index.html`. |

### 1.2 Error envelope

```json
{ "error": "Human readable message", "code": "machine_code (optional)", "requestId": "…" }
```

- `error` is always present on error responses (except the `/health/ready` 503 body, which is `{ "status": "unavailable" }`).
- `code` is present **only** for the codes in §1.4.
- `requestId` is injected into every JSON error body (status ≥ 400 with a string `error`) by `requestContext`, **except**:
  - the **404 "API endpoint not found"** body: `{ "error": "API endpoint not found" }`
  - the **malformed-JSON 400** body: `{ "error": "Request body must be valid JSON" }`

  These two keep a fixed `{ error }` shape; their request id is only in the `X-Request-Id` header. All other errors, including endpoint-level 404s such as `Property not found`, do carry `requestId`.
- The `/health/ready` 503 body has no `error` key, so it has no `requestId` either.

### 1.3 Status codes used

| Status | Used for |
|---|---|
| 200 | Success (reads, updates, deletes, sign-in, logout…). |
| 201 | Resource created. |
| 400 | Validation failure, invalid identifier, invalid cursor/limit/period, business-rule rejection (e.g. bed unavailable). |
| 401 | Missing/expired/revoked access token; bad credentials; invalid/reused refresh token. |
| 403 | Role/permission/property-scope denial; suspended account; stay ended; malformed/invalid JWT. |
| 404 | Unknown API route or unknown/unauthorised-by-lookup record. |
| 409 | Duplicate (email, transaction reference, room number) or state conflict (already reviewed). |
| 413 | Body larger than 100 kb. |
| 422 | `Idempotency-Key` reused with a different request. |
| 429 | Throttled (sign-in, change-password, refresh, admin sign-up). |
| 500 | Unhandled error (`Internal server error`) or a few explicit `Unable to …` messages. |
| 503 | `GET /health/ready` when the database probe fails. |

### 1.4 Machine `code` values

| `code` | Status | Meaning | Emitted by |
|---|---|---|---|
| `token_expired` | 401 | Access JWT expired (signature otherwise valid). Client should call `POST /auth/refresh`. | `authenticateToken` |
| `invalid_refresh_token` | 401 | Refresh token unknown, expired, user inactive/deleted, or token version no longer current. | `POST /auth/refresh` |
| `refresh_reuse_detected` | 401 | A refresh token that was already rotated/revoked was presented; its whole family is revoked. | `POST /auth/refresh` |
| `invalid_idempotency_key` | 400 | `Idempotency-Key` header does not match `^[A-Za-z0-9._:-]{8,128}$`. | idempotency middleware |
| `idempotency_key_reused` | 422 | Same key used by the same user with a different method, path or body. | idempotency middleware |
| `payload_too_large` | 413 | Body exceeds 100 kb. Message: `Request body is too large`. | `errorHandler` |
| `internal_error` | 500 | Unhandled exception. Message: `Internal server error`. | `errorHandler` |

All other errors (including the 401 `Session expired or access reset. Please sign in again.` and 429) have **no** `code`.

---

## 2. Authentication & sessions

### 2.1 Tokens

- **Access token**: JWT (HS256, signed with `JWT_SECRET`), sent as `Authorization: Bearer <token>`. Lifetime = `ACCESS_TOKEN_MINUTES` (default 15); returned as `expiresIn` in **seconds**. Claims: `id, name, email, role, tenantId, propertyIds, tokenVersion, iat, exp`. Admin permissions are **not** in the token; role, permissions, active flag and tenant scope are re-read from the database on every request (the `role` claim is overridden by the DB value). The server only splits the header on a space and takes the second part; the scheme word is not checked.
- **Refresh token**: opaque 32-byte random value (base64url, ~43 chars); only its SHA-256 hash is stored. Lifetime `REFRESH_TOKEN_DAYS` (default 30). Issued by sign-in and change-password (each starts a new *family*).
- **Rotation**: `POST /auth/refresh` revokes the presented token and issues a new one in the same family.
- **Reuse detection**: presenting a token that is already revoked/rotated revokes the entire family, writes audit `REFRESH_TOKEN_REUSE`, returns 401 `refresh_reuse_detected`. Note: a token revoked by logout, change-password, or a previous family revocation is also reported as `refresh_reuse_detected` (not `invalid_refresh_token`).
- **Logout** (`POST /auth/logout`) revokes the presented token's family only; already-issued access tokens stay valid until they expire. **Logout-all** (`POST /auth/logout-all`) bumps the user's `token_version` (all access tokens die immediately) and revokes all refresh tokens.
- Expired/revoked refresh rows are purged on sign-in, refresh and startup (expired, or revoked > 7 days ago).

### 2.2 `authenticateToken` failures [A]

Checked in this order:

| # | Condition | Response |
|---|---|---|
| 1 | No `Authorization` header or no second space-separated part | `401 { error: "Access token required" }` |
| 2 | JWT expired | `401 { error: "Access token expired", code: "token_expired" }` |
| 3 | JWT malformed / bad signature / any other error inside the verification block (including DB errors) | `403 { error: "Invalid or expired token" }` |
| 4 | User row missing **or** `is_active = 0` | `403 { error: "Your account has been deactivated. Contact your Super Admin." }` |
| 5 | JWT `tokenVersion` ≠ DB `token_version` (logout-all, password change/reset, admin suspend/reactivate/reset-access, tenant reset-password) | `401 { error: "Session expired or access reset. Please sign in again." }` (no `code`) |
| 6 | Role `tenant` with no active stay (checked out) | `403 { error: "Your stay has ended. Please contact your property admin." }` |

Because step 6 is inside `authenticateToken`, a checked-out tenant gets 403 on **every** authenticated endpoint (including `/auth/me`, `/auth/change-password`, `/auth/logout-all`).

Note the distinction: **401 `token_expired`** → refresh and retry; **403 `Invalid or expired token`** → the token is unusable (bad signature/garbage), sign in again.

### 2.3 Roles

`superadmin`, `admin`, `tenant`. `staffOnly` = superadmin + admin. Tenant scope (`tenantId`, `propertyIds`) always comes from the tenant's **current active stay** in the database, never from the token.

### 2.4 Admin permission flags

Stored per admin (`users.permissions` JSON; a missing/invalid value or a missing key means **true**). Superadmins always have all three. Tenants have none.

| Flag | Enforced on | Error (403) |
|---|---|---|
| `canEditRentDeposit` | `PUT /tenants/:id` — only when the submitted `rent` or `deposit` differs from the stored value | `Your account is not permitted to edit rent or deposit. Contact your Super Admin.` |
| `canDeleteRecords` | `DELETE /rooms/:id`, `DELETE /expenses/:id`, `DELETE /notices/:id` | `Your account is not permitted to delete records. Contact your Super Admin.` |
| `canExportBackup` | `GET /backup/export` | `Your account is not permitted to export backups. Contact your Super Admin.` |

Not gated by any flag: tenant creation (rent/deposit set freely), room `rentPerBed`, checkout/restore, payments, complaint/notice writes. For the delete routes the permission check runs **before** the 404 and property checks.

### 2.5 Property scoping (`verifyPropertyAccess`)

| Role | Read | Write (`{ write: true }`) |
|---|---|---|
| `superadmin` | always allowed (even for non-existent or archived properties) | always allowed — **archived status is not enforced for superadmin** |
| `admin` | `properties.admin_id = user.id` | same, and property must not be `archived` |
| `tenant` | the tenant's own property only | same, and property must not be `archived` |

Messages differ by route: `Access denied`, `Access denied to this property` (rooms list, availability), `Access denied or property is archived` (writes), `This property is archived` (tenant-portal writes). Access is looked up in the database per request (JWT `propertyIds` is informational).

For `:id` routes the record lookup happens first (404 `… not found`) and the access check second (403), except that tenant receipt requests conceal other tenants' payments as 404. For `:propertyId` routes, an admin gets 403 for any property they do not own (including non-existent ones), while a superadmin gets an empty/zero result on reads. Room, expense and notice creation returns 404 for a missing property after the access check.

### 2.6 Rate limiting and lockout

In-process fixed-window counters (lost on restart, not shared between instances). The window starts at the first counted failure.

| Scope | Key | Limit / window | Counted | Response |
|---|---|---|---|---|
| `POST /auth/sign-in` | client IP + lower-cased trimmed email | `AUTH_MAX_FAILED_ATTEMPTS` (10) per `AUTH_LOCKOUT_MINUTES` (15) | wrong email/password. Reset on a correct password | `429 { error: "Too many failed sign-in attempts. Try again in N minute(s)." }` |
| `POST /auth/change-password` | `user:<id>` | same env values | wrong `currentPassword`; reset on success | `429 { error: "Too many failed attempts. Please try again later." }` |
| `POST /auth/refresh` | `ip` | same env values | invalid and reused refresh tokens; reset on success | `429 { error: "Too many failed refresh attempts. Please try again later." }` |
| `POST /auth/admin-signup` | `ip` | **5 per 60 minutes** (hard-coded) | **every request** (counted before validation, successful or not) | `429 { error: "Too many signup requests. Please try again later." }` |

All 429s set `Retry-After: <seconds>`. Once blocked, even a correct password is rejected with 429 until the window ends. Without `TRUST_PROXY=true`, `req.ip` behind a proxy is the proxy's address, so all users share one bucket for IP-keyed limits.

---

## 3. Cross-cutting behaviours

### 3.1 Idempotency

- Header: `Idempotency-Key: <8–128 chars of A-Z a-z 0-9 . _ : ->`. Optional. Invalid format → `400 { error: "Idempotency-Key must be 8-128 characters of letters, digits, . _ : -", code: "invalid_idempotency_key" }`.
- **Exact routes** (POST only; registered in `routes/index.ts` before the route handlers):
  `/tenant/payments`, `/tenant/complaints`, `/tenant/requests`, `/properties/:propertyId/payments`, `/properties/:propertyId/expenses`, `/properties/:propertyId/notices`.
  On any other route the header is ignored.
- **Not applied to `POST /properties/:propertyId/tenants`**: its response contains a one-time `temporaryPassword`, which must not be persisted in a replay cache.
- Authentication runs first: unauthenticated requests get [A] and nothing is stored. The header is validated after authentication.
- Scope: unique per `(user, key)`. Stored: method, path (including the numeric `:propertyId`, without the `/api/v1` prefix, so the two base URLs share keys), SHA-256 of `JSON.stringify(req.body)` (**key-order sensitive**), status and response body.
- First use executes the handler and stores the response **for any status < 500** — including 400/403/404/409 produced by the handler (not 5xx, not [A] failures).
- Replay (same user, key, method, path, body): handler is not run (no audit, no side effects); the stored status/body are returned with `Idempotent-Replay: true`. Error bodies get the *current* request's `requestId`.
- Reuse with a different method/path/body → `422 { error: "Idempotency-Key was already used with a different request", code: "idempotency_key_reused" }`.
- TTL **24 h**. Expired rows are deleted when that key is looked up, and at server start. Two truly concurrent requests with an unseen key can both execute (the store uses `INSERT OR IGNORE`, there is no lock).

### 3.2 Pagination and delta sync

Supported list endpoints: `GET /properties/:propertyId/tenants`, `/payments`, `/expenses`, `/complaints`. (Audit log has its own variant, §`GET /superadmin/audit-logs`.) All other lists return plain arrays only.

| Query | Rule |
|---|---|
| `limit` | Integer `1..200` (`/^\d{1,6}$/`). Default **50** when pagination is triggered by another parameter. Else `400 limit must be an integer between 1 and 200`. |
| `cursor` | Opaque string from a previous `nextCursor`. Empty/array value or invalid/tampered/foreign → `400 Invalid cursor`. |
| `updated_since` | ISO-8601: `YYYY-MM-DD` or `YYYY-MM-DDTHH:MM[:SS[.fff]]` with optional `Z`/`±HH:MM`. No zone ⇒ UTC; date only ⇒ midnight UTC. Invalid calendar date/time → `400 updated_since must be an ISO-8601 timestamp`. |

- **Opt-in**: if none of `limit`, `cursor`, `updated_since` is present, the endpoint returns the legacy plain array (unbounded, different sort order). If any is present, the envelope is returned:

```json
{ "items": [ … ], "nextCursor": "eyJz…​.abc" , "hasMore": true }
```

  `nextCursor` is `null` when `hasMore` is false.
- **Order**: `id ASC` normally; with `updated_since`: `updated_at ASC, id ASC` and only rows with `updated_at > updated_since` (strict). Paginated order differs from the legacy unpaginated order.
- **Cursors** are `base64url(JSON{s: scope, p: position}) + "." + HMAC-SHA256(JWT_SECRET)`. The scope binds the cursor to: list name, `propertyId`, the list's filters (`period` for payments/expenses; `status` and lower-cased trimmed `q` for tenants) and the `updated_since` value. Changing any of these, or `JWT_SECRET`, invalidates cursors (`400 Invalid cursor`). Cursors are **not** bound to the user or to `limit`. Query `status` values other than `active`/`checkedout` are ignored and scope as empty.
- Hard deletes (expenses, rooms, notices) are not reported by delta sync (no tombstones).
- `tenants.updated_at` is not touched when a payment is approved, so the derived `current_month_paid` can change without the tenant appearing in `updated_since` results.

### 3.3 `period` query

For `GET /properties/:propertyId/payments`, `/expenses`, `/reminders`, `/reports/summary`: `period` must match `^\d{4}-(0[1-9]|1[0-2])$` (YYYY-MM). Empty string is accepted and treated as absent. Other values (including repeated `period=` params) → `400 { error: "period must use YYYY-MM format" }`. Defaults: reminders and summary use the current UTC month; payments and expenses are unfiltered. Payments filter on the stored billing `period`; expenses filter on the month of the expense `date`.

### 3.4 Dates and time

All server dates/times are UTC: `today()` and `currentPeriod()` derive from `new Date().toISOString()`. Between 00:00 and 05:30 IST "today" is still the previous Indian calendar day. Timestamps are ISO-8601 strings with milliseconds and `Z`; dates are `YYYY-MM-DD`.

### 3.5 Numeric identifiers

Router params `:id` and `:propertyId` must match `^[1-9]\d{0,14}$`, otherwise `400 { error: "Invalid identifier" }` — evaluated when the route matches and **before** authentication (so unauthenticated callers also see it). The same applies to the idempotent routes listed in §3.1. Ids in request bodies (`tenantId`, `roomId`, `bedId`) use `z.coerce.number().int().positive()` (numeric strings accepted). Routes accept only the integer id; `public_id` cannot be used in paths.

### 3.6 Money

- Stored as `REAL` rupees; responses return rupees as JSON numbers (arithmetic is done through integer paise internally in `money.ts`, never exposed).
- **Payment `amount`** (`POST /properties/:propertyId/payments`, `POST /tenant/payments`): number or numeric string, at most **2 decimal places** (`/^\d+(\.\d{1,2})?$/` for strings), `> 0`, `≤ 10,000,000`. Any violation yields the endpoint's generic 400 message (the specific "at most 2 decimal places" text is swallowed).
- **Other money inputs** (`rent`, `deposit`, expense `amount`, `rentPerBed`): `nonNegativeNumberSchema` — number or non-empty string converted with `Number()`, finite, `≥ 0`. **No decimal-place limit and no maximum** (e.g. `"0x10"` is accepted as 16, `0` is accepted for expenses).
- Pending and rejected payments are excluded from every total (`current_month_paid`, reminders, summary, ledger).

### 3.7 `public_id` and `updated_at`

- `public_id`: read-only UUID (v4 format) assigned by a DB trigger on `users, properties, rooms, beds, tenants, payments, expenses, complaints, notices, stay_requests`. Exposed **alongside** the integer `id` in the responses noted per endpoint (marked **new: `public_id`**). It is never accepted as input.
- `updated_at`: ISO timestamp maintained by triggers on `tenants, payments, expenses, notices, rooms, complaints, stay_requests` (marked **new: `updated_at`**). It is what `updated_since` filters on.
- Create/update/delete responses return only the integer `id`.
- Not exposed: `public_id` on beds (inside rooms), on the admin list, on payment receipts; `updated_at` on properties and on the rooms list.

---

## 4. Endpoint reference

### 4.1 Health

### GET /health

- **Auth**: public. Not logged on success.
- **200**: `{ "status": "ok", "name": "StayDesk API", "time": "2026-01-01T00:00:00.000Z" }`

### GET /health/ready

- **Auth**: public.
- **200**: `{ "status": "ready" }` · **503**: `{ "status": "unavailable" }` (database probe `SELECT 1` failed).

---

### 4.2 Auth

### POST /auth/sign-in

- **Auth**: public. **Throttled** (§2.6). **Idempotency**: no.
- **Body** (read directly, not via zod): `email` (string, required, non-empty; trimmed, matched case-insensitively), `password` (string, required, non-empty; not trimmed).
- **200**:

```json
{
  "token": "<jwt>", "refreshToken": "<opaque>", "expiresIn": 900,
  "user": { "id": 2, "name": "…", "email": "…", "role": "admin", "phone": "…|null",
            "tenantId": null, "propertyIds": [1], "is_active": true,
            "permissions": { "canEditRentDeposit": true, "canDeleteRecords": true, "canExportBackup": true } }
}
```

  `tenantId` only for tenants (undefined → omitted otherwise); `propertyIds`: all ids for superadmin, the admin's property, the tenant's property; `permissions` only for admin/superadmin (superadmin always all `true`).
- **Errors**: 400 `Email and password are required` · 429 (above) · 401 `Invalid email or password` (unknown email and wrong password are indistinguishable; counted) · 403 `Your account has been suspended. Please contact your Super Admin.` (checked **after** a correct password, and the throttle counter is already reset) · 403 `Your stay has ended. Please contact your property admin.` (tenant without active stay).
- **Side effects**: new refresh-token family; audit `USER_SIGN_IN` (`Role: <role>`). Failed sign-ins are not audited.

### POST /auth/admin-signup

- **Auth**: public. **Throttled** 5/hour/IP, counting every call (§2.6).
- **Body**:

| Field | Type | Required | Validation |
|---|---|---|---|
| `name` | string | yes | trimmed, 1–120 |
| `email` | string | yes | trimmed, valid email, ≤254; stored lower-case |
| `phone` | string | yes | trimmed, 1–50 |
| `password` | string | yes | `^(?=.*[A-Z])(?=.*[0-9])(?=.*[!@#$%^&*]).{8,128}$` (upper-case + digit + one of `!@#$%^&*`) |
| `requestedPropertyId` | string | no | trimmed, ≤120, default `''`; free text, stored as-is |

- **201**: `{ "id": 5, "message": "Admin access request submitted for Super Admin approval" }`
- **Errors**: 429 · 400 `Enter a valid name, email, phone number, and password` · 409 `An account with this email already exists` (a user exists — reveals account existence) · 409 `An admin access request for this email is already pending Super Admin approval`.
- **Behaviour**: if a previous request for the email exists with status `approved` or `rejected`, it is overwritten and reset to `pending` (same `id`, audit text `re-submitted`).
- **Side effects**: audit `ADMIN_SIGNUP_REQUEST` (user id `null`, details `Admin request submitted|re-submitted: <email>`).

### GET /auth/me

- **Auth**: any authenticated [A].
- **200**: `{ "user": {…}, "tenantDetails": {…}|null, "properties": […] }`
  - `user`: `id, name, email, role, phone, is_active (boolean), permissions` (admin/superadmin only).
  - `tenantDetails` (tenants only, else `null`): all `tenants` columns (`id, public_id, user_id, property_id, room_id, bed_id, name, phone, email, id_type, id_detail, emergency_name, emergency_phone, share_contact, rent, deposit, joined_date, checkout_date, status, created_at, updated_at`) plus `room_number, bed_number, property_name, property_address`. **new: `public_id`, `updated_at`**.
  - `properties` (admin: own; superadmin: all; tenant: `[]`): property rows (see `GET /properties`), each with `sharing_rents`.
- **Errors**: 404 `User not found` (effectively unreachable after [A]).

### PUT /auth/profile

- **Auth**: any authenticated user [A].
- **Body**: `name` (trimmed, 1–120 characters) and `phone` (trimmed, 1–30 characters). Other fields, including email, are rejected.
- **200**: `{ "message": "Profile updated" }`.
- **400**: `Enter a valid name and phone number`.
- **Effects**: updates the caller and any active tenant record in one transaction; audit `UPDATE_PROFILE`.

### POST /auth/deletion-requests

- **Auth**: authenticated tenant or property admin. A Super Admin cannot use this endpoint for an app-level request.
- **Body**: optional `reason` (trimmed string, at most 1000 characters); other fields are rejected.
- **201**: `{ "id": number, "message": "Request submitted for review. No account data has been deleted." }`.
- **Errors**: 400 invalid body · 403 role denied · 409 an unreviewed request already exists for the caller.
- **Effects**: records a request for Super Admin review; audit `REQUEST_ACCOUNT_DELETION` records its ID, not its reason. No user or data is deleted.

### GET /auth/deletion-requests

- **Auth**: authenticated tenant or property admin.
- **200**: only the caller's requests, newest first: `[{ "id", "reason", "status", "review_note", "created_at", "reviewed_at" }]`.

### POST /auth/change-password

- **Auth**: any authenticated [A]. **Throttled** per user (§2.6).
- **Body**: `currentPassword` (string, 1–128, required), `newPassword` (string, 8–128, must contain a letter and a digit, required).
- **200**: `{ "token", "refreshToken", "expiresIn", "message": "Password updated. Other devices have been signed out." }` (a fresh session replaces the current one).
- **Errors**: 400 `New password must be 8-128 characters with at least one letter and one number` (any schema failure) · 400 `New password must be different from the current password` · 429 · 400 `Current password is incorrect` (counted).
- **Side effects**: password hash updated, `token_version` + 1 (all other access tokens die → 401 `Session expired or access reset…`), **all** refresh tokens revoked, new family issued; audit `CHANGE_PASSWORD`.

### POST /auth/refresh

- **Auth**: public (refresh token in body). **Throttled** per IP.
- **Body**: `refreshToken` (string, 1–512, required).
- **200**: `{ "token", "refreshToken", "expiresIn" }` (no `user`). The old refresh token is revoked.
- **Errors**: 429 · 400 `refreshToken is required` · 401 `Invalid refresh token` + `invalid_refresh_token` (unknown token; expired; user missing/inactive; stored token version ≠ current — in the last three cases the family is revoked) · 403 `Your stay has ended. Please contact your property admin.` (tenant checked out; family revoked) · 401 `Session expired. Please sign in again.` + `refresh_reuse_detected` (already-revoked token presented).
- **Side effects**: audit `REFRESH_TOKEN_REUSE` on reuse. Failures count toward the IP throttle; success resets it.

### POST /auth/logout

- **Auth**: public. **Body**: `refreshToken` (string 1–512).
- **200**: always `{ "message": "Signed out" }`, even for a missing/invalid/unknown token (no error is ever returned).
- **Side effects**: if the token exists, its family is revoked and audit `USER_SIGN_OUT` is written. The access token is not revoked.

### POST /auth/logout-all

- **Auth**: any authenticated [A].
- **200**: `{ "message": "Signed out of all devices" }`.
- **Side effects**: `token_version` + 1 (the caller's own access token is also invalidated), all refresh tokens revoked; audit `LOGOUT_ALL`.

---

### 4.3 Properties & sharing rents

Property row (`p.*`): `id, public_id, name, address, city, phone, email, upi_id, bank_account_name, bank_account_number, bank_ifsc, status ('active'|'archived'), admin_id, created_at`. **new: `public_id`** (no `updated_at`).

### GET /properties

- **Auth**: any authenticated [A]; result depends on role.
- **200**: array of property rows, each plus `sharing_rents: [{ capacity, rent_per_bed, room_count }]`:
  - superadmin: all (active first, then by id) plus `admin_name, admin_email, admin_active (0|1|null), room_count, active_tenants`.
  - admin: own property plus `room_count, active_tenants`.
  - tenant: the active stay's property (`SELECT *`, no counts); `[]` if none.
- Note: tenants also receive `admin_id` and the bank/UPI fields.

### POST /properties

- **Auth**: role `superadmin` [A][R].
- **Body**:

| Field | Type | Required | Validation / default |
|---|---|---|---|
| `name` | string | yes | trimmed, 1–120 |
| `address` | string\|null | no | ≤500, default `''` |
| `city` | string\|null | no | ≤120, default `''` |
| `phone` | string\|null | no | ≤50, default `''` |
| `email` | string\|null | no | ≤254, default `''` (not format-checked) |
| `upi_id` | string\|null | no | ≤120, default `''` |
| `bank_account_name` | string\|null | no | ≤120, default `''` |
| `bank_account_number` | string\|null | no | ≤64, default `''` |
| `bank_ifsc` | string\|null | no | ≤20, default `''`, upper-cased |
| `adminId` | int\|numeric string\|null\|`''` | no | positive; `null`/`''` = unassigned |

- **201**: `{ "id": 3, "message": "Property created successfully" }`
- **Errors**: 400 `Enter valid property details` · 400 `Selected Admin account does not exist` (role must be `admin`; an *inactive* admin is accepted) · 500 `Unable to create property`.
- **Side effects**: status `active`; the given admin is detached from any property they previously had (1:1 rule); audit `CREATE_PROPERTY`.

### PUT /properties/:id

- **Auth**: role `superadmin` [A][R][ID]. **Full replacement**: omitted optional text fields are reset to `''`.
- **Body**: same as `POST /properties`. `adminId` is only applied when the key is **present** in the body (`null`/`''` unassigns).
- **200**: `{ "message": "Property updated successfully" }`
- **Errors**: 404 `Property not found` (checked before body validation) · 400 `Enter valid property details` · 400 `Selected Admin account does not exist`.
- **Side effects**: audit `UPDATE_PROPERTY`. Assigning an admin removes them from their other property **and silently replaces the property's previous admin**.

### POST /properties/:id/archive

- **Auth**: role `superadmin` [A][R][ID]. No body.
- **200**: `{ "message": "<name> archived successfully" }` · **404** `Property not found`.
- **Effects**: status → `archived` (idempotent). Admins/tenants of the property keep read access; their writes fail with the "archived" 403s. Superadmin writes are still allowed. Audit `ARCHIVE_PROPERTY`.

### POST /properties/:id/restore

- **Auth**: role `superadmin` [A][R][ID]. No body.
- **200**: `{ "message": "<name> restored successfully" }` · **404** `Property not found`. Audit `RESTORE_PROPERTY`.

### GET /superadmin/properties/:id/sharing-rents

- **Auth**: role `superadmin` [A][R][ID].
- **200**: `[{ "capacity": 2, "rent_per_bed": 6000, "room_count": 3 }]` sorted by capacity (saved rates override the minimum current room rent; capacities with a saved rate but no rooms have `room_count` 0).
- **404** `Property not found`.

### PUT /superadmin/properties/:id/sharing-rents

- **Auth**: role `superadmin` [A][R][ID].
- **Body**: `rates`: array (may be empty) of `{ capacity: int 1–12 (coerced), rentPerBed: non-negative number }`; capacities must be unique.
- **200**: `{ "sharing_rents": [ … as above … ], "message": "Sharing-type rents updated for <name>" }`
- **Errors**: 404 `Property not found` · 400 `Each sharing type must have a unique capacity (1-12) and non-negative rent amount.`
- **Effects**: upserts the saved rate and sets `rent_per_bed` on **all existing rooms** of that capacity (existing tenants' `rent` is not changed). Audit `UPDATE_SHARING_RENTS`.

---

### 4.3b Tenant invitations (onboarding not yet available)

Invitation issuance is an API foundation only: applicants cannot yet submit a
signup, verify email, or be admitted. Do not distribute codes until onboarding is
implemented. Codes expire seven days after issuance and are intended for one
application; only their SHA-256 hashes are stored. Revocation will not affect
an application already submitted.

### POST /properties/:propertyId/tenant-invitations

Staff with write access to an active property can create an invitation. Returns
`201 { id, expiresAt, code }`; the secret is shown only in this response, which
has `Cache-Control: no-store`. Archived properties are rejected. [A] [R] [ID]

### GET /properties/:propertyId/tenant-invitations

Staff with property read access receive an array of `{ id, created_at,
expires_at, revoked_at, consumed_at }`. Codes and hashes are never returned.
[A] [R] [ID]

### DELETE /properties/:propertyId/tenant-invitations/:id

Staff with property write access revoke a code. Returns 404 for an unknown or
wrong-property invitation and 409 if already revoked. [A] [R] [ID]

---

### 4.3c Tenant applications

Public endpoints need no authentication, are throttled per IP, and need
`EMAIL_PROVIDER=smtp` (with `SMTP_URL` and `EMAIL_FROM`); otherwise they return
503 and no invitation is consumed. Submission consumes the invitation in the same
transaction as the application, so a code cannot be reused. Revoking a code does not
affect an application already submitted. Applicants have no account until staff
approve. Approval never links to an existing account by email.

### POST /public/tenant-applications

- **Body**: `code, name, phone, email, password` (8+ chars with upper-case, digit and one of `!@#$%^&*`), `idType, idDetail`.
- **201** `{ id, emailSent, message }`. If `emailSent` is false, request a new code. **400** invalid input or invitation. **409** `Unable to submit an application with these details` (existing account or pending application; deliberately non-specific). **429**, **503**.

### POST /public/tenant-applications/verify-email

- **Body**: `{ code: "<applicationId>.<token>" }` from the email; valid for 24 hours, single use.
- **200** verified; **400** invalid or expired; **429**.

### POST /public/tenant-applications/resend-verification

- **Body**: `{ email }`. Always **200** with the same message whether or not an application exists. **503** when email is not configured.

### GET /properties/:propertyId/tenant-applications

- **Auth**: staff, PA-read [A][R][ID]. Returns applications (pending first) with `email_verified_at` and `identity_verified_at`; no password material.

### POST /properties/:propertyId/tenant-applications/:id/verify-identity

- **Auth**: staff, PA-write [A][R][ID]. Records the manual identity check. **404** if not pending or already verified.

### POST /properties/:propertyId/tenant-applications/:id/approve

- **Auth**: staff, PA-write [A][R][ID]. **Body**: `roomId, bedId, rent, deposit?, joinedDate (YYYY-MM-DD)`.
- Requires verified email and identity. In one transaction creates the tenant account, tenant record and occupies the vacant bed. **409** not verified, already reviewed or account exists; **400/404** unavailable bed or room outside the property.

### POST /properties/:propertyId/tenant-applications/:id/reject

- **Auth**: staff, PA-write [A][R][ID]. **Body**: `note?`. **409** if already reviewed.

---

### 4.3d Platform operator (separate identity realm)

The SaaS operator lives in `platform_operators`, not `users`. Operator tokens are
signed with a key derived from `JWT_SECRET` and carry audience `operator`, so tenant,
admin and Super Admin tokens are rejected on `/operator/*` and operator tokens are
rejected everywhere else. Operators sign in again after 30 minutes (no refresh token).
Create the first operator on the server with
`npm run operator:create -- <email> "<name>"`, which prints a one-time password
(the development seed also creates `operator@staydesk.in` / `Operator@123`).
Reviewing a request only records a decision; no data is deleted.

### POST /operator/sign-in

- **Body**: `{ email, password }`. **200** `{ token, expiresIn, operator }`. **401** generic failure; **429** after repeated failures.

### GET /operator/me

- **Auth**: operator token. Returns `{ id, name, email }`; **401** otherwise.

### GET /operator/overview

- **Auth**: operator token. Returns `{ totals, properties[] }` with bed occupancy and active tenant counts; no personal data.

### GET /operator/app-deletion-requests

- **Auth**: operator token. Pending first.

### PUT /operator/app-deletion-requests/:id/review

- **Auth**: operator token. **Body**: `{ decision: "approve"|"reject", note? }`. **404** unknown, **409** already reviewed.

### POST /superadmin/app-deletion-requests

- **Auth**: role `superadmin` [A][R]. **Body**: `{ reason? }`. **201** `{ id, message }`; **409** if one is pending.

### GET /superadmin/app-deletion-requests

- **Auth**: role `superadmin` [A][R]. The caller's own requests.

---

### 4.3e Device notifications and password recovery

Push delivery uses `PUSH_PROVIDER=expo` (Expo push service) and device tokens saved
by the app; with the default `console` provider nothing leaves the server. Emailed
password reset needs `EMAIL_PROVIDER=smtp` and returns 503 otherwise. Reset codes are
8 digits, stored hashed, valid 30 minutes, locked after 5 wrong attempts, and a
successful reset signs the account out everywhere.

### POST /auth/push-token

- **Auth**: any authenticated. **Body**: `{ token, platform: "android"|"ios" }`. A token belongs to the last user who registered it. **200**.

### DELETE /auth/push-token

- **Auth**: any authenticated. **Body**: `{ token }`. **200**.

### POST /auth/forgot-password

- **Body**: `{ email }`. Always **200** with the same message whether or not the account exists; **429** when throttled; **503** if email is not configured.

### POST /auth/reset-password

- **Body**: `{ email, code, newPassword }`. **200**; **400** invalid input or invalid/expired code; **429**.

---

### 4.4 Rooms & beds

### GET /properties/:propertyId/rooms

- **Auth**: staff, PA-read [A][R][ID]. Not paginated.
- **200**: array ordered by floor, room number:

```json
[{ "id": 1, "public_id": "…", "property_id": 1, "room_number": "101", "floor": 1, "capacity": 3,
   "rent_per_bed": 6000, "room_type": "Non-AC", "has_bathroom": 0, "created_at": "…",
   "occupied": 1, "vacant": 2,
   "beds": [{ "id": 1, "room_id": 1, "bed_number": "A", "status": "occupied",
              "tenant_id": 7, "tenant_name": "…", "tenant_phone": "…", "tenant_status": "active" }] }]
```

  `has_bathroom` is `0|1`. `vacant = capacity − occupied` (so `maintenance` beds count as vacant). **new: `public_id`** (room level only).
- **Errors**: 403 `Access denied to this property`.
- **Side effects**: superadmin access writes audit `SUPPORT_VIEW_ROOMS` (`Property ID <id>`).

### GET /properties/:propertyId/beds/availability

- **Auth**: staff, PA-read [A][R][ID].
- **Query**: `startDate`, `endDate` — both required `YYYY-MM-DD` valid calendar dates, `endDate ≥ startDate`.
- **200**: `[{ "room_id", "room_number", "bed_id", "bed_number", "status", "isAvailable": true }]`. `isAvailable` = bed status is `vacant` **and** no tenant of that bed (any status, including checked-out) has `joined_date ≤ endDate` and `COALESCE(checkout_date, 9999-12-31) ≥ startDate`.
- **Errors**: 403 `Access denied to this property` · 400 `Valid startDate and endDate values are required, with endDate on or after startDate` (access is checked first).

### POST /properties/:propertyId/rooms

- **Auth**: staff, PA-write [A][R][ID]. **Idempotency**: no.
- **Body**:

| Field | Type | Required | Validation / default |
|---|---|---|---|
| `roomNumber` | string | yes | trimmed, ≥1 |
| `floor` | int (coerced) | no | 0–20, default 1 |
| `capacity` | int (coerced) | yes | 1–12 |
| `rentPerBed` | non-negative number | no | else the property's saved rate for that capacity, else `6000` |
| `roomType` | string | no | trimmed ≥1, default `Non-AC` |
| `hasBathroom` | boolean | no | default `false` |

- **201**: `{ "id": 12, "message": "Room created successfully with beds" }`
- **Errors**: 403 `Access denied or property is archived` · 404 `Property not found` · 400 `Room number, valid capacity, floor and rent details are required` · 409 `Room number already exists in this property`.
- **Effects**: creates `capacity` beds named `A, B, C…` (all `vacant`); inserts the property's sharing rate for that capacity if absent. Audit `CREATE_ROOM`.

### DELETE /rooms/:id

- **Auth**: staff + permission `canDeleteRecords`, PA-write [A][R][ID]. Check order: role → permission → lookup → access.
- **200**: `{ "message": "Room deleted successfully" }`
- **Errors**: 403 permission message (§2.4) · 404 `Room not found` · 403 `Access denied or property is archived` · 400 `Cannot delete room while active tenants are staying in it. Please relocate or check out tenants first.` · 400 `Cannot delete room with tenant history; tenant records must be retained.`
- **Effects**: beds cascade-deleted; the property's saved sharing rate for that capacity is removed when no room of that capacity remains. Audit `DELETE_ROOM`.

---

### 4.5 Tenants

### GET /properties/:propertyId/tenants

- **Auth**: staff, PA-read [A][R][ID]. **Pagination**: yes (§3.2; scope includes `status` and `q`).
- **Query**: `status` = `active` | `checkedout` (anything else ignored); `q` = case-insensitive substring over `name, phone, room_number, email, id_detail` (trimmed; must be a single string); plus `limit`, `cursor`, `updated_since`.
- **200**: plain array (order: status, room number, bed number) or the page envelope. Item: all `tenants` columns — `id, public_id, user_id, property_id, room_id, bed_id, name, phone, email, id_type, id_detail, emergency_name, emergency_phone, share_contact (0|1), rent, deposit, joined_date, checkout_date, status, created_at, updated_at` — plus `room_number, bed_number, current_month_paid` (sum of **paid** payments for the current UTC month). **new: `public_id`, `updated_at`**.
- **Errors**: 403 `Access denied` · 400 `q must be a single string` / `limit must be an integer between 1 and 200` / `updated_since must be an ISO-8601 timestamp` / `Invalid cursor`.
- **Side effects**: superadmin → audit `SUPPORT_VIEW_TENANTS`.

### POST /properties/:propertyId/tenants

- **Auth**: staff, PA-write [A][R][ID]. **Idempotency: no** (response holds a one-time password).
- **Body**:

| Field | Type | Required | Validation / default |
|---|---|---|---|
| `name` | string | yes | trimmed ≥1 |
| `phone` | string | yes | trimmed ≥1 |
| `email` | string | no | valid email or `''` |
| `roomId`, `bedId` | int (coerced) | yes | positive |
| `rent` | non-negative number | yes | see §3.6 |
| `deposit` | non-negative number | no | default 0 |
| `joinedDate` | `YYYY-MM-DD` | yes | valid calendar date |
| `idType` | string | no | default `Not recorded` |
| `idDetail` | string | no | default `''` |
| `emergencyName` / `emergencyPhone` | string | no | `emergency_name` / `emergency_phone` (snake_case) accepted as fallbacks; default `''` |
| `shareContact` | boolean | no | default `false` (lets roommates see the phone) |
| `createPortalAccount` | boolean | no | default `false` |

- **201**: `{ "id": 42, "message": "Tenant added and assigned successfully", "temporaryPassword": "…" }`. `temporaryPassword` (12 random base64url chars) is present **only** when a **new** user account was created, is returned once, and cannot be read again (use `POST /tenants/:id/reset-password`).
- **Account rules**: an account is created when `createPortalAccount` is true **or** an `email` is supplied. Login email = `email`, else `<digits-of-phone>@staydesk.in`, lower-cased. If a **tenant** user with that email already exists it is linked (no new password, no `temporaryPassword`; password unchanged). If a non-tenant user has that email → 409.
- **Errors**: 403 `Access denied or property is archived` · 400 `Name, phone, room, bed, rent and joined date are required` · 404 `Selected room not found in this property` · 400 `Selected bed is already occupied or unavailable` (400, not 409) · 409 `That email is already assigned to a non-tenant account` · 500 `Unable to add tenant`.
- **Effects**: tenant `status = active`; bed → `occupied`. Audit `ADD_TENANT`. The bed's date availability is **not** consulted (only `status = vacant`).

### PUT /tenants/:id

- **Auth**: staff, PA-write [A][R][ID]; `canEditRentDeposit` when rent/deposit change. **Full replacement** of editable fields: omitted optional fields reset (`email` → NULL, `deposit` → 0, `idType` → `Not recorded`, `idDetail`/emergency → `''`, `shareContact` → false), so omitting `deposit` on a tenant with a non-zero deposit counts as a deposit change.
- **Body**: `name`, `phone` (required), `email`, `rent` (required), `deposit`, `idType`, `idDetail`, `emergencyName`/`emergencyPhone` (+ snake_case fallbacks), `shareContact` — same rules as creation. Room, bed, joined date and status cannot be changed.
- **200**: `{ "message": "Tenant updated successfully" }`
- **Errors**: 404 `Tenant not found` · 403 `Access denied or property is archived` · 400 `Invalid tenant details` · 403 `Your account is not permitted to edit rent or deposit. Contact your Super Admin.`
- **Effects**: works on checked-out tenants too; does not touch the linked login account (name/phone/email). Audit `UPDATE_TENANT`.

### POST /tenants/:id/reset-password

- **Auth**: staff, PA-write [A][R][ID].
- **200**: `{ "temporaryPassword": "…", "message": "Password reset for <name>. Share the temporary password securely." }`
- **Errors**: 404 `Tenant not found` · 403 `Access denied or property is archived` · 400 `This tenant has no portal account to reset`.
- **Effects**: new random password; `token_version` + 1 and all refresh tokens revoked (tenant is signed out everywhere). Works for checked-out tenants too. Audit `RESET_TENANT_PASSWORD`.

### POST /tenants/:id/checkout

- **Auth**: staff, PA-write [A][R][ID].
- **Body** (optional): `checkoutDate` `YYYY-MM-DD` (default: today, UTC). Not validated against the joined date or the future.
- **200**: `{ "message": "Tenant checked out and bed freed successfully" }`
- **Errors**: 404 `Active tenant not found` (missing **or** not active) · 403 `Access denied or property is archived` · 400 `checkoutDate must be a valid YYYY-MM-DD date` · 409 `Tenant bed is no longer occupied`.
- **Effects**: tenant → `checkedout`, `checkout_date` set; bed → `vacant`. **Portal access ends immediately** because tenant requests need an active stay: every authenticated call → 403 `Your stay has ended…`, sign-in → 403, refresh → 403 (+ family revoked). `token_version` is not bumped. The login account and payment history are kept. Audit `CHECKOUT_TENANT`.

### POST /tenants/:id/restore

- **Auth**: staff, PA-write [A][R][ID].
- **200**: `{ "message": "Tenant restored successfully" }`
- **Errors**: 404 `Checked out tenant not found` (missing or not checked out) · 403 `Access denied or property is archived` · 400 `Original bed is no longer vacant. Restore is only possible when the original bed is vacant.` (bed reassignment is not implemented).
- **Effects**: tenant → `active`, `checkout_date` cleared, original bed → `occupied`; the tenant's existing credentials work again. Audit `RESTORE_TENANT`.

---

### 4.6 Payments & receipts

Payment row: `id, public_id, updated_at, property_id, tenant_id, period, amount, date, method ('UPI'|'Cash'|'Bank transfer'|'Cheque'|'Other'), ref, receipt_no, status ('paid'|'pending'|'rejected'; legacy `null` = paid), created_at, tenant_name, tenant_phone, room_number, bed_number`. **new: `public_id`, `updated_at`**.

### GET /properties/:propertyId/payments

- **Auth**: staff, PA-read [A][R][ID]. **Pagination**: yes (scope includes `period`).
- **Query**: `period` (§3.3), `limit`, `cursor`, `updated_since`.
- **200**: plain array (order `date DESC, id DESC`) or page envelope. Includes **all** statuses (pending rows carry `receipt_no` = `PENDING-<uuid>`).
- **Errors**: 400 `period must use YYYY-MM format` (after [A][R], before the property-access check) · 403 `Access denied` · pagination 400s.
- **Side effects**: superadmin → audit `SUPPORT_VIEW_PAYMENTS`.

### POST /properties/:propertyId/payments

- **Auth**: staff, PA-write [A][R][ID]. **Idempotency: yes.** Records an already-verified payment.
- **Body**:

| Field | Type | Required | Validation |
|---|---|---|---|
| `tenantId` | int (coerced) | yes | positive |
| `period` | string | yes | `YYYY-MM` |
| `amount` | number\|string | yes | §3.6 (>0, ≤10,000,000, ≤2 dp) |
| `method` | enum | yes | `UPI`, `Cash`, `Bank transfer`, `Cheque`, `Other` (case-sensitive) |
| `ref` | string | yes | trimmed 1–120 |
| `date` | `YYYY-MM-DD` | no | default today (UTC); not range-checked |

- **201**: `{ "id": 9, "receipt_no": "SD-2026-001", "message": "Payment recorded" }`
- **Errors**: 403 `Access denied or property is archived` · 400 `Tenant, period, a positive amount, method and reference are required` · 404 `Active tenant not found in this property` · 409 `A payment with this transaction reference already exists` (case-insensitive, per property, ignoring rejected payments).
- **Effects**: `status = paid`, `receipt_no = SD-<year of date>-<NNN>` (sequence per year prefix). Audit `RECORD_PAYMENT`.

### GET /payments/:id/receipt

- **Auth**: any authenticated [A][ID]; PA-read; tenants only their own payments.
- **200**: `id, property_id, tenant_id, period, amount, date, method, ref, receipt_no, status, created_at, tenant_name, tenant_phone, room_number, bed_number, monthly_rent, property_name, property_address, property_city`. (No `public_id`/`updated_at`.)
- **Errors**, in order: 404 `Receipt not found` (including another tenant's payment when requested by a tenant) · 403 `Access denied` (property not accessible) · 404 `Receipt is available only for verified payments` (status `pending` or `rejected`).
- **Side effects**: superadmin → audit `SUPPORT_VIEW_RECEIPT`, written before the "verified" check (so it is logged even when the response is 404).

### PUT /payments/:id/review

- **Auth**: staff, PA-write [A][R][ID].
- **Body**: `decision` (`approve`|`reject`, required), `note` (string ≤500, default `''`).
- **200**: `{ "status": "paid", "receipt_no": "SD-2026-002", "message": "Payment approved and receipt issued" }` or `{ "status": "rejected", "message": "Payment rejected" }` (`receipt_no` only on approval).
- **Errors**: 404 `Payment not found` · 403 `Access denied or property is archived` · 400 `Choose approve or reject, with an optional note of up to 500 characters` · 409 `This payment has already been reviewed` (anything not `pending`, including legacy `null` status).
- **Effects**: approve → `paid`, real `receipt_no`, and `date` **overwritten with today (UTC)**; reject → `rejected` with `review_note`. Audit `APPROVE_PAYMENT` / `REJECT_PAYMENT`. Best-effort push notification (console adapter) to the tenant's user when they have one: `Payment approved` / `Payment rejected`, data `{ paymentId }`; failures are swallowed.

---

### 4.7 Finance (reminders, expenses, reports)

### GET /properties/:propertyId/reminders

- **Auth**: staff, PA-read [A][R][ID]. Not paginated.
- **Query**: `period` (default current UTC month).
- **200**: one entry per **active** tenant (including fully paid ones — filter on `isFullyPaid`):

```json
[{ "id": 7, "name": "…", "phone": "…", "rent": 6000, "room_number": "101", "bed_number": "A",
   "property_name": "…", "paid_amount": 2000, "balance": 4000, "isFullyPaid": false,
   "whatsappUrl": "https://wa.me/91…?text=…", "reminderText": "Hi …, this is a friendly reminder that ₹4000 rent is pending for 2026-01 for Room 101 (…). Kindly clear the dues or reach out if already paid. Thank you!" }]
```

  `paid_amount` counts only `paid` payments for that period; `balance = max(0, rent − paid)`. Phone normalisation: non-digits stripped; if the digits start with `91` they are used as-is, otherwise `91` is prefixed (a 10-digit number that itself begins with `91` therefore gets no country code).
- **Errors**: 400 `period must use YYYY-MM format` · 403 `Access denied`.

### GET /properties/:propertyId/expenses

- **Auth**: staff, PA-read [A][R][ID]. **Pagination**: yes (scope includes `period`).
- **Query**: `period` (filters on the month of the expense `date`), `limit`, `cursor`, `updated_since`.
- **200**: array (order `date DESC, id DESC`) or page envelope. Item: `id, public_id, updated_at, property_id, category, amount, date, note, created_at`. **new: `public_id`, `updated_at`**.
- **Errors**: 400 period/pagination · 403 `Access denied`.

### POST /properties/:propertyId/expenses

- **Auth**: staff, PA-write [A][R][ID]. **Idempotency: yes.**
- **Body**: `category` (string ≥1), `amount` (non-negative number, §3.6 — `0` allowed, no 2-dp limit), `date` (`YYYY-MM-DD`), `note` (string ≥1) — all required.
- **201**: `{ "id": 4, "message": "Expense recorded" }`
- **Errors**: 403 `Access denied or property is archived` · 404 `Property not found` · 400 `Category, amount, date, and note are required`.
- **Effects**: audit `ADD_EXPENSE`.

### DELETE /expenses/:id

- **Auth**: staff + `canDeleteRecords`, PA-write [A][R][ID].
- **200**: `{ "message": "Expense deleted" }`
- **Errors**: 403 permission · 404 `Expense not found` · 403 `Access denied or property is archived`.
- **Effects**: hard delete. Audit `DELETE_EXPENSE`.

### GET /properties/:propertyId/reports/summary

- **Auth**: staff, PA-read [A][R][ID].
- **Query**: `period` (default current UTC month).
- **200**:

```json
{ "period": "2026-01", "expectedRent": 18000, "collectedRent": 12000, "outstandingRent": 6000,
  "totalExpenses": 2500, "netCashFlow": 9500, "totalDeposits": 12000,
  "totalBeds": 10, "occupiedBeds": 6, "vacantBeds": 4, "occupancyRate": 60,
  "expenseBreakdown": [{ "category": "Electricity", "cat_total": 2500 }] }
```

  `expectedRent`, `outstandingRent` and `totalDeposits` are computed from **currently active** tenants regardless of `period`; `collectedRent` = paid payments with that billing `period`; `totalExpenses`/breakdown = expenses dated in that month; `netCashFlow = collectedRent − totalExpenses`; `occupancyRate` = rounded percentage; `vacantBeds = totalBeds − occupiedBeds` (maintenance beds count as vacant). Pending/rejected payments are excluded.
- **Errors**: 400 period · 403 `Access denied`. Superadmin on a non-existent property receives zeros.

---

### 4.8 Complaints, stay requests & notices

### GET /properties/:propertyId/stay-requests

- **Auth**: staff, PA-read [A][R][ID].
- **200**: array of stay requests including `tenant_name` and `room_number`, newest first.
- **Errors**: 403 `Access denied`. Superadmin reads are audited as `SUPPORT_VIEW_STAY_REQUESTS`.

### PUT /stay-requests/:id/review

- **Auth**: staff, PA-write [A][R][ID].
- **Body**: `decision` (`approve` or `reject`), optional `remark` (up to 500 characters).
- **200**: `{ "message": "Stay request reviewed" }`.
- **Errors**: 404 `Stay request not found` · 403 `Access denied or property is archived` · 400 invalid decision or remark · 409 `This stay request has already been reviewed`.
- **Effects**: atomically changes a pending or in-progress request to approved or rejected, records the remark visible to the tenant, and audits `REVIEW_STAY_REQUEST`. The decision does not change occupancy or check out the tenant.

### GET /properties/:propertyId/complaints

- **Auth**: staff, PA-read [A][R][ID]. **Pagination**: yes.
- **200**: array (order `status ASC, created_at DESC`) or page envelope. Item: `id, public_id, property_id, tenant_id, title, description, category, priority, status ('pending'|'in_progress'|'resolved'), resolution_note, created_at, updated_at (nullable), tenant_name, tenant_phone, room_number`. **new: `public_id`, `updated_at`**.
- **Errors**: 403 `Access denied` · pagination 400s.

### PUT /complaints/:id/status

- **Auth**: staff, PA-write [A][R][ID].
- **Body**: `status` (`pending`|`in_progress`|`resolved`, required), `resolutionNote` (string, default `''`; overwrites the stored note).
- **200**: `{ "message": "Complaint status updated" }`
- **Errors**: 404 `Complaint not found` · 403 `Access denied or property is archived` · 400 `Invalid status`.
- **Effects**: any transition allowed; no notification. Audit `UPDATE_COMPLAINT_STATUS`.

### GET /properties/:propertyId/notices

- **Auth**: any authenticated (admins, superadmin, and tenants of the property) PA-read [A][ID]. Not paginated.
- **200**: array ordered `created_at DESC`; item: `id, public_id, property_id, title, message, priority, created_at, updated_at`. **new: `public_id`, `updated_at`**.
- **Errors**: 403 `Access denied`.

### POST /properties/:propertyId/notices

- **Auth**: staff, PA-write [A][R][ID]. **Idempotency: yes.**
- **Body**: `title` (string ≥1), `message` (string ≥1), `priority` (string ≥1, default `normal`; free text).
- **201**: `{ "id": 3, "message": "Notice posted" }`
- **Errors**: 403 `Access denied or property is archived` · 404 `Property not found` · 400 `Title and message are required`.
- **Effects**: audit `CREATE_NOTICE`. No tenant notification is sent.

### DELETE /notices/:id

- **Auth**: staff + `canDeleteRecords`, PA-write [A][R][ID].
- **200**: `{ "message": "Notice deleted" }`
- **Errors**: 403 permission · 404 `Notice not found` · 403 `Access denied or property is archived`. Audit `DELETE_NOTICE`.

---

### 4.9 Tenant portal

All endpoints require role `tenant`. Non-tenants receive 403 with a route-specific message. Data is resolved from the caller's **active** stay (404 `Stay not found` if none, which [A] normally pre-empts with 403).

### GET /tenant/me

- **Auth**: tenant [A]. **403** `Tenant portal is for registered tenants` for other roles.
- **200**: all `tenants` columns (see `GET /auth/me`) plus `room_number, floor, capacity, room_type, bed_number, property_name, property_address, property_city, property_phone, property_email, property_upi_id, property_bank_account_name, property_bank_account_number, property_bank_ifsc, currentPeriod, currentMonthPaid, currentMonthDue`. `currentMonthDue = max(0, rent − currentMonthPaid)`; only `paid` payments count. **new: `public_id`, `updated_at`**.
- **404** `Tenant record not found`.

### GET /tenant/roommates

- **Auth**: tenant [A]. **403** `Only tenants can view roommates`.
- **200**: `[{ "id", "name", "bedNumber", "phone" }]` — active tenants in the same room except the caller, ordered by bed. `phone` is `''` unless that roommate has `share_contact = 1`. Note camelCase `bedNumber`.
- **404** `Stay not found`.

### GET /tenant/payments

- **Auth**: tenant [A]. **403** `Tenant access only`.
- **200**: array (`date DESC, id DESC`) of all the tenant's payments in all statuses: payment columns (`id, public_id, property_id, tenant_id, period, amount, date, method, ref, receipt_no, status, created_at, review_note, reviewed_at, reviewed_by, updated_at`) plus `room_number, bed_number, property_name`. **new: `public_id`, `updated_at`**.
- **404** `Stay not found`.

### POST /tenant/payments

- **Auth**: tenant [A], PA-write. **Idempotency: yes.**
- **Body**:

| Field | Type | Required | Validation |
|---|---|---|---|
| `amount` | number\|string | yes | §3.6 |
| `ref` | string | yes | trimmed 3–120 (UTR / transaction reference) |
| `method` | enum | no | default `UPI`; same enum as admin payments |
| `period` | string | no | `YYYY-MM`, default current UTC month |

- **201**: `{ "id": 15, "status": "pending", "message": "Payment submitted for admin verification. A receipt is issued once it is approved." }`
- **Errors**: 403 `Tenant access only` · 404 `Stay not found` · 403 `This property is archived` · 400 `Enter a positive amount and the transaction reference or UTR number` · 409 `A payment with this transaction reference already exists` · 404 `Active tenant not found in this property`.
- **Effects**: `status = pending`, `receipt_no = PENDING-<uuid>`; excluded from every total until an admin approves it (`PUT /payments/:id/review`). Audit `SUBMIT_PAYMENT`. No notification is sent to staff.

### GET /tenant/ledger

- **Auth**: tenant [A]. **403** `Tenant access only`.
- **Query** (both required): `fromPeriod`, `toPeriod` as `YYYY-MM`, `toPeriod ≥ fromPeriod`, at most 240 months apart.
- **200**: `[{ "period": "2026-01", "rentDue": 6000, "paid": 2000, "balance": 4000 }]` — one row per month in the range **and** within the stay (joined month … checkout month, or open-ended). `rentDue` is the tenant's **current** `rent` for every month; `paid` sums `paid` payments for that period; `balance = max(0, rentDue − paid)`. May be `[]`.
- **Errors**: 400 `Use valid fromPeriod and toPeriod values in YYYY-MM format, no more than 20 years apart` · 404 `Stay not found`.

### POST /tenant/complaints

- **Auth**: tenant [A], PA-write. **Idempotency: yes.**
- **Body**: `title` (≥1), `description` (≥1) required; `category` (string ≥1, default `General`); `priority` (`low`|`medium`|`high`|`urgent`, default `medium`).
- **201**: `{ "id": 8, "message": "Complaint submitted" }`
- **Errors**: 403 `Tenant access only` · 404 `Stay not found` · 403 `This property is archived` · 400 `Title and description are required`.
- Status starts as `pending`. No audit entry, no notification.

### GET /tenant/complaints

- **Auth**: tenant [A]. **403** `Tenant access only`.
- **200**: array (`created_at DESC`) of the tenant's complaints (`SELECT *`): `id, public_id, property_id, tenant_id, title, description, category, priority, status, resolution_note, created_at, updated_at`. **new: `public_id`, `updated_at`**. **404** `Stay not found`.

### POST /tenant/requests

- **Auth**: tenant [A], PA-write. **Idempotency: yes.**
- **Body**: `title` (≥1), `description` (≥1), `request_type` (`Bed Change`|`Room Change`|`Visitor`|`Move Out`) required; `target_date` (`YYYY-MM-DD` or `''`; `''`/omitted → `null`).
- **201**: `{ "id": 2, "message": "Request submitted successfully" }`
- **Errors**: 403 `Tenant access only` · 404 `Stay not found` · 403 `This property is archived` · 400 `Request type, title, and description are required`.
- Status starts `pending`. No audit entry. **No staff endpoint exists to view or process stay requests** (see §6).

### GET /tenant/requests

- **Auth**: tenant [A]. **403** `Tenant access only`.
- **200**: array (`created_at DESC, id DESC`): `id, public_id, property_id, tenant_id, request_type, title, description, target_date, status ('pending'|'in_progress'|'approved'|'rejected'|'completed'), admin_remark, created_at, updated_at`. **new: `public_id`, `updated_at`**. **404** `Stay not found`.

---

### 4.10 Super admin (admins, admin requests, audit logs)

All endpoints: role `superadmin` [A][R].

### GET /superadmin/audit-logs

- **Auth**: superadmin. Not the standard pagination: always returns the envelope; no `updated_since`.
- **Query**: `limit` (1–200, default 50); `cursor`; `action` (exact match); `userId` (positive int); `from`, `to` (ISO date or timestamp, inclusive; a date-only `to` means end of that UTC day `23:59:59.999`).
- **200**: `{ "items": [{ "id", "user_id", "user_name", "user_email", "user_role", "action", "details", "ip", "created_at" }], "nextCursor": "…"|null, "hasMore": false }` — newest first (`id DESC`). User fields are `null` for anonymous actions (e.g. `ADMIN_SIGNUP_REQUEST`) or deleted users. The cursor is bound to the filter set.
- **Errors** (checked in this order): 400 `limit must be an integer between 1 and 200` · 400 `<action|userId|from|to> is invalid` (empty or repeated parameter) · 400 `userId is invalid` · 400 `<from|to> must be an ISO-8601 date or timestamp` · 400 `Invalid cursor`.
- **Side effects**: writes audit `VIEW_AUDIT_LOG` (details: JSON of the filters) after querying — one row per page fetched.

### GET /superadmin/admins

- **200**: `[{ "id", "name", "email", "phone", "is_active": true, "permissions": { "canEditRentDeposit", "canDeleteRecords", "canExportBackup" }, "assigned_property_id": 1|null, "assigned_property_name": …|null, "assigned_property_status": …|null, "created_at" }]` ordered by id (role `admin` only). No `public_id`.

### POST /superadmin/admins

- **Body**:

| Field | Type | Required | Validation / default |
|---|---|---|---|
| `name` | string | yes | trimmed 1–120 |
| `email` | string | yes | valid email ≤254; stored lower-case |
| `phone` | string | no | ≤50, default `''` |
| `password` | string | yes | 6–128 (weaker than the self-signup policy) |
| `propertyId` | int\|numeric string\|null\|`''` | no | positive |
| `permissions` | object | no | optional booleans `canEditRentDeposit`, `canDeleteRecords`, `canExportBackup`; missing ⇒ `true` |

- **201**: `{ "id": 6, "message": "Admin appointed successfully" }`
- **Errors**: 400 `Enter a valid admin name, email, password, phone, assignment, and permissions` · 409 `An account with this email already exists` · 404 `Selected property not found`.
- **Effects**: active admin, `token_version` 1; assigning a property silently replaces that property's previous admin. Audit `APPOINT_ADMIN`.

### PUT /superadmin/admins/:id

- **Path**: `:id` [ID]. **Body** (all optional): `name` (1–120), `phone` (≤50), `propertyId` (applied only when the key is present; `null`/`''` unassigns), `permissions` (merged over the stored flags).
- **200**: `{ "message": "Admin assignment and permissions updated" }`
- **Errors**: 404 `Admin account not found` (before validation; also for non-admin ids) · 400 `Enter valid admin name, phone, assignment, and permissions` · 404 `Selected property not found`.
- **Effects**: takes effect on the next request (permissions are read from the DB). `token_version` is not bumped. Audit `UPDATE_ADMIN`.

### POST /superadmin/admins/:id/status

- **Body**: `isActive` (boolean, required).
- **200**: `Admin account activated` | `Admin suspended and removed from their Property Admin position` (as `{ "message": … }`).
- **Errors**: 404 `Admin account not found` · 400 `isActive must be a boolean`.
- **Effects**: `token_version` + 1 (both directions); suspension unassigns the admin's property (reactivation does not restore it). Suspended users: sign-in 403 `Your account has been suspended. Please contact your Super Admin.`; existing tokens 403 `Your account has been deactivated. Contact your Super Admin.`. Audit `ACTIVATE_ADMIN` / `SUSPEND_ADMIN`.

### POST /superadmin/admins/:id/reset-access

- **Body**: `password` (optional; trimmed; `''` or 6–128 chars).
- **200**: `Admin password updated and active sessions revoked without affecting tenant data.` (password given) or `Admin sessions revoked cleanly without affecting tenant data.` (omitted/blank).
- **Errors**: 404 `Admin account not found` · 400 `Password must be empty or contain at least 6 characters`.
- **Effects**: `token_version` + 1 (+ new hash). Refresh tokens become unusable through the version check. Audit `RESET_ADMIN_ACCESS`.

### DELETE /superadmin/admins/:id

- **200**: `{ "message": "Admin removed cleanly; all properties and tenant data remain intact." }`
- **Errors**: 404 `Admin account not found`.
- **Effects**: the user row is deleted (refresh tokens cascade), their property's `admin_id` → `NULL`. Audit `REMOVE_ADMIN`.

### GET /superadmin/admin-requests

- **200**: `[{ "id", "name", "email", "phone", "requested_property_id" (free-text string|null), "status" ('pending'|'approved'|'rejected'), "reviewer_note", "assigned_property_id", "created_at", "reviewed_at", "assigned_property_name" }]`; pending first, then newest first. The stored password hash is not exposed.

### POST /superadmin/admin-requests/:id/approve

- **Body** (optional): `propertyId` (int|numeric string|null|`''`), `permissions` (as above, missing ⇒ `true`).
- **200**: `{ "id": <new admin user id>, "message": "<name> approved as Admin" }`
- **Errors** (the body is validated **before** the record lookup): 400 `Enter a valid property assignment and permissions` · 404 `Admin signup request not found` · 400 `This signup request has already been processed` · 409 `An active user already exists for this email` · 404 `Selected property not found`.
- **Effects**: creates the admin with the password given at sign-up; assigned property's previous admin is silently replaced; request → `approved`. Audit `APPROVE_ADMIN_REQUEST`.

### POST /superadmin/admin-requests/:id/reject

- **Body** (optional): `note` (string ≤1000).
- **200**: `{ "message": "Admin signup request rejected" }`
- **Errors**: 400 `Reviewer note must be 1000 characters or fewer` · 404 `Admin signup request not found` · 400 `This signup request has already been processed`.
- **Effects**: request → `rejected` with `reviewer_note`; the applicant may re-submit. Audit `REJECT_ADMIN_REQUEST`.

### GET /superadmin/deletion-requests

- **Auth**: Super Admin only.
- **200**: account-deletion review queue: `[{ "id", "user_id", "user_name", "user_email", "user_role", "reason", "status", "review_note", "created_at", "reviewed_at" }]`. Pending requests appear first, then newest first. User fields can be null if the account was removed separately.

### PUT /superadmin/deletion-requests/:id/review

- **Auth**: Super Admin only.
- **Body**: `decision` (`approve` or `reject`); optional `note` (trimmed string, at most 1000 characters). Other fields are rejected.
- **200**: `{ "message": "Decision recorded. No account data has been deleted." }`.
- **Errors**: 400 invalid body · 404 request not found · 409 already reviewed.
- **Effects**: atomically records the decision, reviewer and timestamp; audit `REVIEW_ACCOUNT_DELETION` records the request ID and decision. Neither approval nor rejection deletes any data.

---

### 4.11 Backup export

### GET /backup/export

- **Auth**: staff + `canExportBackup` [A][R]. Check order: role → permission → property access.
- **Query**: `propertyId` (optional). Not format-validated by the id regex: a non-numeric, `0`, negative or non-integer value gives `403 Access denied` for admins, while a superadmin with a non-existent id gets an empty export.
- **Scope**: with `propertyId` → that property (PA-read; archived allowed). Without it → superadmin: everything; admin: the admin's property (an admin with no property gets empty sheets).
- **200**: binary `.xlsx` with `Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` and `Content-Disposition: attachment; filename="staydesk-backup-<all-properties|property-N>-<YYYY-MM-DD>.xlsx"`. Sheets: `Properties, Rooms, Beds, Tenants, Payments, Expenses` (payments include pending/rejected rows and their status). Public ids and `updated_at` are not exported.
- **Errors**: 403 permission · 403 `Access denied`.
- **Side effects**: **two** audit rows per export: `EXPORT_BACKUP` (`Property IDs: …` / `All properties`, written before building the workbook) and `EXPORT_BACKUP` (`Excel export (Property ID: N|ALL)`, written after).

---

## 5. Appendices

### Appendix A — Audit-log actions

Written by `logAudit(userId, action, details, ip)`; `ip` is `req.ip`. Query via `GET /superadmin/audit-logs`.

| Action | Where | Details |
|---|---|---|
| `USER_SIGN_IN` | `POST /auth/sign-in` | `Role: <role>` |
| `ADMIN_SIGNUP_REQUEST` | `POST /auth/admin-signup` | `Admin request submitted\|re-submitted: <email>` (user id null) |
| `CHANGE_PASSWORD` | `POST /auth/change-password` | `Password changed by account owner` |
| `REQUEST_ACCOUNT_DELETION` | `POST /auth/deletion-requests` | `Request ID <id>` |
| `REVIEW_ACCOUNT_DELETION` | `PUT /superadmin/deletion-requests/:id/review` | `Request ID <id>: <decision>` |
| `REFRESH_TOKEN_REUSE` | `POST /auth/refresh` | `Rotated refresh token reused; session family revoked` |
| `USER_SIGN_OUT` | `POST /auth/logout` | `Refresh token family revoked` |
| `LOGOUT_ALL` | `POST /auth/logout-all` | `All sessions revoked` |
| `CREATE_PROPERTY` | `POST /properties` | `Property: <name>` |
| `UPDATE_PROPERTY` | `PUT /properties/:id` | `Updated property ID <id>` |
| `ARCHIVE_PROPERTY` | `POST /properties/:id/archive` | `Archived <name>` |
| `RESTORE_PROPERTY` | `POST /properties/:id/restore` | `Restored <name>` |
| `UPDATE_SHARING_RENTS` | `PUT /superadmin/properties/:id/sharing-rents` | `Updated sharing-type rents for <name>` |
| `CREATE_ROOM` | `POST /properties/:propertyId/rooms` | `Room <no> (capacity: <n>)` |
| `DELETE_ROOM` | `DELETE /rooms/:id` | `Room <no>` |
| `ADD_TENANT` | `POST /properties/:propertyId/tenants` | `Tenant <name> assigned to Bed <bed>` |
| `UPDATE_TENANT` | `PUT /tenants/:id` | `Tenant ID <id> updated` |
| `RESET_TENANT_PASSWORD` | `POST /tenants/:id/reset-password` | `Tenant ID <id>` |
| `CHECKOUT_TENANT` | `POST /tenants/:id/checkout` | `Checked out <name>` |
| `RESTORE_TENANT` | `POST /tenants/:id/restore` | `Restored <name>` |
| `RECORD_PAYMENT` | `POST /properties/:propertyId/payments` | `Receipt <no>: ₹<amount> (<period>)` |
| `APPROVE_PAYMENT` / `REJECT_PAYMENT` | `PUT /payments/:id/review` | `Payment ID <id>` |
| `SUBMIT_PAYMENT` | `POST /tenant/payments` | `Payment ID <id>: ₹<amount>` |
| `ADD_EXPENSE` | `POST /properties/:propertyId/expenses` | `<category>: ₹<amount> (<note>)` |
| `DELETE_EXPENSE` | `DELETE /expenses/:id` | `Deleted <category> expense of ₹<amount>` |
| `UPDATE_COMPLAINT_STATUS` | `PUT /complaints/:id/status` | `Complaint ID <id> set to <status>` |
| `CREATE_NOTICE` | `POST /properties/:propertyId/notices` | `Notice: <title>` |
| `DELETE_NOTICE` | `DELETE /notices/:id` | `Deleted notice: <title>` |
| `APPOINT_ADMIN` | `POST /superadmin/admins` | `Appointed admin <email>` |
| `UPDATE_ADMIN` | `PUT /superadmin/admins/:id` | `Updated admin ID <id> assignment & permissions` |
| `ACTIVATE_ADMIN` / `SUSPEND_ADMIN` | `POST /superadmin/admins/:id/status` | `Admin <email>` |
| `RESET_ADMIN_ACCESS` | `POST /superadmin/admins/:id/reset-access` | `Reset access for <email>` |
| `REMOVE_ADMIN` | `DELETE /superadmin/admins/:id` | `Removed admin <email>` |
| `APPROVE_ADMIN_REQUEST` / `REJECT_ADMIN_REQUEST` | `POST /superadmin/admin-requests/:id/approve\|reject` | `Approved\|Rejected <email>` |
| `VIEW_AUDIT_LOG` | `GET /superadmin/audit-logs` | JSON of filters |
| `EXPORT_BACKUP` | `GET /backup/export` | written twice (see endpoint) |
| `SUPPORT_VIEW_ROOMS` | `GET /properties/:propertyId/rooms` (superadmin only) | `Property ID <id>` |
| `SUPPORT_VIEW_TENANTS` | `GET /properties/:propertyId/tenants` (superadmin only) | `Property ID <id>` |
| `SUPPORT_VIEW_PAYMENTS` | `GET /properties/:propertyId/payments` (superadmin only) | `Property ID <id>` |
| `SUPPORT_VIEW_RECEIPT` | `GET /payments/:id/receipt` (superadmin only) | `Payment ID <id>` |

Not audited: failed sign-ins, tenant complaints/requests, other read endpoints (reminders, expenses, complaints, notices, summary, availability), health.

### Appendix B — Environment variables

Loaded from `.env` in the working directory (if present) and `process.env`; invalid values stop the server at start-up (`Invalid server configuration. Check these environment variables: …`).

| Variable | Default | Rules / effect |
|---|---|---|
| `NODE_ENV` | `development` | `development` \| `test` \| `production`. In `test`, logging is silent. |
| `PORT` | `5000` | 1–65535 |
| `JWT_SECRET` | — (required) | ≥32 chars. In production a value matching `/change.?me\|replace\|example\|placeholder/i` is rejected. Also signs pagination cursors. |
| `DB_PATH` | `backend/data/staydesk.db` | resolved against the working directory |
| `CORS_ORIGINS` | `http://localhost:5173` | comma-separated allowed origins |
| `SEED_DEMO_DATA` | `false` | `true`/`false`; forbidden in production |
| `AUTH_MAX_FAILED_ATTEMPTS` | `10` | 1–1000; sign-in, change-password, refresh throttles |
| `AUTH_LOCKOUT_MINUTES` | `15` | 1–1440; window for the same throttles |
| `ACCESS_TOKEN_MINUTES` | `15` | 1–1440; access JWT lifetime / `expiresIn` |
| `REFRESH_TOKEN_DAYS` | `30` | 1–365 |
| `TRUST_PROXY` | `false` | `true` ⇒ `trust proxy = 1` (real client IP for throttles/audit) |
| `EMAIL_PROVIDER`, `SMS_PROVIDER`, `PUSH_PROVIDER` | `console` | only `console` is valid (logs metadata, sends nothing) |
| `STORAGE_PROVIDER` | `local` | only `local` is valid |
| `LOG_LEVEL` | `info` | `debug`\|`info`\|`warn`\|`error`; optional, read from `process.env` directly |
| `VITE_API_URL` | empty | frontend only; not used by the server |

Hard-coded (no env): body limit 100 kb, idempotency TTL 24 h, admin-signup throttle 5/hour, page limits 50 default / 200 max, refresh revoked-row retention 7 days.

### Appendix C — Failure triage

| Symptom | Likely cause | Check |
|---|---|---|
| 401 `Access token expired` + `token_expired` | Access JWT older than `ACCESS_TOKEN_MINUTES` | Client should `POST /auth/refresh`; check device clock and the configured lifetime. |
| 401 `Session expired or access reset. Please sign in again.` (no code) | `token_version` changed: logout-all, change/reset password, admin suspend/reactivate/reset-access | Audit log for `LOGOUT_ALL`, `CHANGE_PASSWORD`, `RESET_ADMIN_ACCESS`, `SUSPEND_ADMIN`, `RESET_TENANT_PASSWORD`. |
| 401 `Access token required` | Missing/ malformed `Authorization` header | Header must be `Bearer <token>` (two space-separated parts). |
| 403 `Invalid or expired token` | Bad signature (different `JWT_SECRET`), garbage token, or an error during verification | Compare `JWT_SECRET` between instances; re-sign-in. |
| 403 `Your account has been deactivated…` | `is_active = 0` or user deleted | Admin status via `GET /superadmin/admins`. |
| 403 `Your stay has ended. Please contact your property admin.` | Tenant has no active stay (checked out) — affects all endpoints, sign-in and refresh | Tenant `status`/`checkout_date`; `POST /tenants/:id/restore` if wrongly checked out. |
| 403 `Your account is not permitted to …` | Admin permission flag false (§2.4) | `permissions` in `GET /superadmin/admins`; `PUT /superadmin/admins/:id`. |
| 403 `Access denied` / `Access denied to this property` / `…or property is archived` | Admin does not own the property (non-existent properties look the same), or property archived (writes) | `properties.admin_id`, property `status`. |
| 403 `Insufficient permissions for this resource` | Wrong role (e.g. tenant on a staff route) | Caller role in `/auth/me`. |
| 404 `… not found` vs 403 | `:id` routes look up the record first (404) then check access (403); `:propertyId` routes never 404 | Whether the record id exists vs belongs to another property. |
| 404 `API endpoint not found` (no `requestId` in body) | Wrong path/method under `/api` or `/api/v1` | Use `X-Request-Id` header; verify against this document. |
| 400 `Invalid identifier` | Non-numeric/zero/leading-zero/>15-digit `:id`/`:propertyId` (even without a token) | Path param; `public_id` is not accepted. |
| 400 `Invalid cursor` | Tampered cursor, cursor reused with a different property/period/status/`q`/`updated_since`, different `JWT_SECRET`, empty value | Re-start paging without `cursor` when changing filters. |
| 400 `limit must be an integer between 1 and 200` | `limit` 0, >200, non-numeric | — |
| 400 `period must use YYYY-MM format` | Bad/duplicated `period` | e.g. `2026-01`. |
| 400 `Request body must be valid JSON` (no `requestId`) | Malformed JSON | Content-Type and payload. |
| 400 generic validation messages | Zod schema failure; messages are generic and do not name the field | Compare body with the table of that endpoint (amount decimals, enum case, date format). |
| 409 `A payment with this transaction reference already exists` | Same `ref` (case-insensitive) already used in the property by a non-rejected payment | Payments list for that `ref`. |
| 409 `This payment has already been reviewed` | Payment not `pending` | Payment `status`. |
| 409 `An account with this email already exists` / `Room number already exists in this property` | Unique conflicts | — |
| 422 `Idempotency-Key was already used with a different request` | Same key for different path/method/body (body key order matters), by the same user within 24 h | Generate a new key per logical operation. |
| 400 `invalid_idempotency_key` | Key not 8–128 chars of `A-Za-z0-9._:-` | — |
| Idempotent replay returns an old error | Handler errors < 500 are cached for 24 h (`Idempotent-Replay: true`) | Use a fresh key after fixing the request. |
| 429 on sign-in | `AUTH_MAX_FAILED_ATTEMPTS` failures for the same IP + email within `AUTH_LOCKOUT_MINUTES` | `Retry-After`; env values; restart clears the in-memory counters; behind a proxy set `TRUST_PROXY`. |
| 429 on admin sign-up | 5 calls/hour/IP (every call counts) | `Retry-After`. |
| 401 `refresh_reuse_detected` | Refresh token already rotated/revoked (client race, two tabs, logout, password change) — family revoked | Client must keep only the newest refresh token and serialise refresh calls; re-sign-in. |
| 401 `invalid_refresh_token` | Unknown/expired token, user inactive, version mismatch | `REFRESH_TOKEN_DAYS`, user state. |
| 500 `Internal server error` + `internal_error` | Unhandled error | Server log line `unhandled_error` with the same `requestId`. |
| Receipt 404 `Receipt is available only for verified payments` | Payment is `pending` or `rejected` | Payment `status`. |
| Totals look too low | Pending/rejected payments are excluded from all totals | Approve pending payments. |

---

## 6. Observed code inconsistencies (for reviewers)

These are behaviours of the current code that look unintended or surprising; the endpoint sections above document them as implemented.

1. Resolved: repeated or structured tenant `q` parameters return 400.
2. Resolved for room, expense and notice creation: missing properties return 404 after access checks; reads still return empty results.
3. Superadmin bypasses the archived-property write block although the error text says "or property is archived".
4. `POST /auth/admin-signup` counts every request toward its 5/hour limit (including successes and validation errors) and discloses whether an email already has an account (409).
5. Idempotency caches handler 4xx responses for 24 h and hashes `JSON.stringify(body)` (key-order sensitive); concurrent first uses of a key are not serialised.
6. Resolved: `rent`, `deposit`, expense `amount` and `rentPerBed` accept only plain decimal amounts (at most two decimals, below 1,000,000,000); hex/exponent strings are rejected with 400.
7. Reuse detection treats any previously revoked refresh token (logout, password change) as `refresh_reuse_detected`, writes a `REFRESH_TOKEN_REUSE` audit row and counts a throttle failure.
8. Resolved: `POST /tenants/:id/restore` no longer suggests an unsupported room/bed edit. Restoring to another bed remains unavailable.
9. Resolved: staff can list and review tenant stay requests; review records a decision but does not change occupancy.
10. Date handling is UTC (`today()`, `currentPeriod()`): early-morning IST actions get the previous date/month. Payment approval overwrites the payment `date` with the approval date.
11. Resolved: a 10-digit number gets the `91` prefix; other lengths are used as given (leading zeros removed).
12. `PUT /properties/:id` and `PUT /tenants/:id` are full replacements: omitted optional fields are wiped/reset (tenant `deposit` reset to 0 also triggers the `canEditRentDeposit` check).
13. Property/admin assignment silently displaces the property's existing admin (`POST/PUT /superadmin/admins`, approve) and `adminId` of an inactive admin is accepted on property create/update.
14. `GET /backup/export` writes two `EXPORT_BACKUP` audit rows per export (see endpoint); `GET /backup/export?propertyId=abc` returns 403 rather than 400.
15. Inconsistent status codes/messages: unavailable bed → 400 (other duplicates 409); processed signup request → 400 (state conflicts elsewhere 409); suspended-account messages differ between sign-in (`suspended`) and token use (`deactivated`); admin sign-up password policy (upper+digit+symbol), admin-create (min 6) and change-password (letter+digit) all differ; approve/reject validate the body before checking the request exists, while other `:id` routes check existence first.
16. Receipt IDs belonging to other tenants are concealed with 404. The receipt body still omits `public_id`/`updated_at` unlike the other payment payloads.
17. Derived fields: `tenants.updated_at` does not change when payments are approved, so `current_month_paid` changes are invisible to `updated_since`; summary `expectedRent`/`outstandingRent`/`totalDeposits` ignore the requested `period`; the tenant ledger applies the current `rent` to all past months.
18. `GET /api` now returns the API JSON 404 instead of falling through to the SPA. Legacy `/api/*` responses intentionally lack `X-API-Version` for compatibility.
