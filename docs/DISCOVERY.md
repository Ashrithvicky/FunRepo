# Backend discovery

Discovery only. No application code or data was changed in this phase.

## Client surface map

Evidence uses the source paths and line numbers from this workspace snapshot.
Those are historical references: API source and tests now live under
`apps/api/`, while the existing SQLite database remains under `backend/data/`.

### Roles and login

- The database constraint and TypeScript client model recognize exactly `superadmin`, `admin`, and `tenant` (`backend/db.ts:20-30`; `src/types.ts:1`). A historical migration explicitly converts the old `owner` role to `admin` (`backend/db.ts:215-265`). The active code therefore has no separate `owner`, `staff`, or `manager` role.
- `admin` is the assigned property operator/manager, not the platform operator: the access matrix calls the column “Admin / PG manager”, while the sign-in role cards describe “Admin” as managing assigned property rooms and tenants (`ROLE_ACCESS_MATRIX.md:3-14`; `src/pages/SignIn.tsx:51-69`). A separate `superadmin` represents the business/platform owner and can manage properties and Admin accounts (`src/pages/superadmin/SuperAdminPortal.tsx:45-57,217-226`).
- There is one sign-in UI component with role-specific route/card selection, but all role choices call the same `POST /api/auth/sign-in` endpoint. `AuthContext.signIn` passes an optional expected role to the client-side check; the backend authenticates by email/password and returns the actual role (`src/pages/SignIn.tsx:35-47,654-696`; `src/context/AuthContext.tsx:16-23,65-83`; `src/services/api.ts:49-58`; `backend/index.ts:39-113`).
- The current UI has role-specific paths (`/admin/sign-in`, `/tenant/sign-in`, `/super-admin/sign-in`) but they are not separate applications or API realms (`src/pages/SignIn.tsx:41-45`).
- Super-admins log in through the same user table, password verifier, JWT issuer, and `/api/auth/sign-in` endpoint as other roles. The issued JWT contains the `superadmin` role; the client then renders the platform console (`backend/index.ts:39-111`; `backend/auth.ts:60-78`; `src/App.tsx:26-58`). There is no separate platform auth endpoint or platform user table.

### Application surfaces

- Owner/admin and tenant portals are in the same React application. `App.tsx` checks the authenticated `user.role` and renders `TenantProfileCreation`/`TenantPortal`, `SuperAdminPortal`, or `ManagementPortal` (`src/App.tsx:22-58`).
- The Admin management experience contains Dashboard, Rooms & Beds, Tenants, Rent & Payments, Reminders, Expenses, Complaints, Notices, and Backup tabs (`src/components/ManagementPortal.tsx:91-103,138-196`). The Super Admin console includes property portfolio, Admin governance and Admin signup approvals, and can open the same property-management view (`src/pages/superadmin/SuperAdminPortal.tsx:35-56,188-194`).
- `www/index.html` is a separate, self-contained HTML/CSS/JavaScript demo. Its inline content identifies it as a local prototype and says its records stay in the browser (`www/index.html:7-8,50-80,139`). The current Vite build outputs `dist`, and the server serves `dist` when present (`vite.config.ts:4-8`; `backend/index.ts:2042-2049`). Nothing inspected references `www/` from the build or the API. It is therefore a legacy prototype, not the current React app.
- The frontend API client uses relative `/api` by default, supports `VITE_API_URL`, and Vite proxies `/api` to `http://localhost:5000` (`src/services/api.ts:15-27`; `vite.config.ts:10-17`). The API server defaults to port 5000 (`backend/index.ts:18-25`).

### Tenant account provisioning

- When an Admin adds a tenant, the server creates a tenant login only if `createPortalAccount` is truthy or an email was supplied. It uses the supplied email or a phone-derived `<digits>@staydesk.in` address, Since Phase 7 it generates a random one-time temporary password (returned once as `temporaryPassword` in the create response) instead of a fixed default. This is owner/Admin-created access, not a self-service activation flow.
- The seed script creates tenant users with a shared demo password (`backend/seed.ts:186-266,273-305`). The sign-in screen also has browser-side tenant signup screens, but no tenant-signup API endpoint exists in the server or API client. A tenant's credentials are thus provisioned by the existing server behavior; invite/activation is a new flow, not current contract.
- Admin signup has a public server endpoint that creates or reopens a pending request, with the password stored as a bcrypt hash until approval (`backend/index.ts:115-159`). The UI offers signup paths for each selected role (`src/pages/SignIn.tsx:41-45,789-790`); only Admin signup has a corresponding API operation in `src/services/api.ts:60-73`.

### Target-model differences and compatibility implications

- The target separates the PG App (owner/admin and tenant) from the SaaS Provider site (platform operator). Current `superadmin` is in the shared `users` table and normal login endpoint, so migrating it to a platform realm needs a legacy sign-in compatibility path if the untouched frontend is to remain usable.
- The role called `admin` is the property's manager/administrator; historical `owner` records are migrated to that role. Treating `admin` as the target PG App owner role is a product-role mapping, not proof that the current admin is an independent property owner. There is one assigned Admin per property in current governance behavior (`backend/index.ts:254-259,1484-1533`; `src/pages/superadmin/SuperAdminPortal.tsx:501-503`).
- Current IDs are SQLite integer IDs. The target requires UUID primary keys, so a migration must persist a complete old-ID-to-new-UUID mapping and preserve relationships.
- Current monetary columns are SQLite `REAL` rupees, while the target requires integer paise. Conversion must be explicit and reconciled; do not copy floating point values as paise.
- Existing tenant invite activation, refresh-token rotation, mobile bootstrap/config, device tokens, idempotency, delta sync, ETags, files, asynchronous exports, and platform-specific authentication do not exist in the current client/server contract.

## Existing HTTP contract

All paths below are served under `/api`; the table omits that common prefix for readability. JSON success fields retain the current naming (a mix of camelCase and snake_case). Unless stated otherwise, errors are JSON `{ "error": "<message>" }`; there is no shared error handler/envelope. Missing/invalid bearer token is handled by auth middleware. `requireRole` or route-specific role/property checks determine authorization. Successful GETs return 200; create routes generally return 201; successful updates/deletes generally return 200. Error status codes below are only the deliberately emitted codes visible in the route; uncaught failures may use Express's default 500 response.

### Shared and authentication

| Method and path | Auth / role | Request | Success response | Explicit errors |
|---|---|---|---|---|
| `GET /health` | Public | None | `{status:"ok",name:"StayDesk API",time:<ISO string>}` | None explicitly |
| `POST /auth/sign-in` | Public; one endpoint for all roles | `{email,password}` | `{token,user:{id,name,email,role,phone?,tenantId?,propertyIds,is_active,permissions?}}` | 400 missing credentials; 401 invalid credentials; 403 suspended account |
| `POST /auth/admin-signup` | Public | `{name,email,phone,password,requestedPropertyId?}` | 201 `{id,message}` | 400 missing fields; 409 existing user or pending request |
| `GET /auth/me` | Bearer; any active role | None | `{user,tenantDetails,properties}`; tenant gets tenant details, admin gets assigned properties, superadmin gets all properties; properties include `sharing_rents` | 401/403 auth errors; 404 user missing |

At discovery time, the token used a hard-coded fallback JWT secret if `JWT_SECRET` was absent and expired after 7 days. The interim file-backed implementation now validates required environment values through `backend/config.ts` and no longer falls back to a default secret; the 7-day lifetime is unchanged. Middleware returns `{error}` with 401 for a missing token, 401 for token-version mismatch, and 403 for inactive/invalid/expired token (`backend/auth.ts:6-7,60-119`). Password hashing is synchronous bcryptjs. The sign-in endpoint logs `USER_SIGN_IN` and returns the role-specific shape (`backend/index.ts:39-111`).

### Properties, rooms, beds and tenant management

| Method and path | Auth / role | Request | Success response | Explicit errors |
|---|---|---|---|---|
| `GET /properties` | Bearer; any role, scoped by role | None | Array of properties; admin sees assigned, tenant sees own property, superadmin sees all; rows include sharing-rent data | Tenant without stay receives `[]` |
| `POST /properties` | Bearer; superadmin | Property fields `{name,address?,city?,phone?,email?,upi_id?,bank_account_name?,bank_account_number?,bank_ifsc?,adminId?}` | 201 `{id,message}` | 400 missing name or invalid Admin; DB errors are returned as `{error}` |
| `PUT /properties/:id` | Bearer; superadmin | Same property fields; `adminId` optional and treated specially when present | `{message}` | 400 missing name/invalid Admin; 404 absent property |
| `POST /properties/:id/archive` | Bearer; superadmin | None | `{message}` | 404 absent property |
| `POST /properties/:id/restore` | Bearer; superadmin | None | `{message}` | 404 absent property |
| `GET /superadmin/properties/:id/sharing-rents` | Bearer; superadmin | Path property ID | Array of `{capacity,rent_per_bed,room_count}` | 404 absent property |
| `PUT /superadmin/properties/:id/sharing-rents` | Bearer; superadmin | `{rates:[{capacity,rentPerBed}]}`; capacity 1–12, rent non-negative | `{sharing_rents:[...],message}` | 400 invalid rate; 404 absent property |
| `GET /properties/:propertyId/rooms` | Bearer; property access required | Path property ID | Array of rooms with `occupied`, `vacant`, `beds`; beds include status and optional active tenant details | 403 property access denied |
| `POST /properties/:propertyId/rooms` | Bearer; superadmin/admin, writable property | `{roomNumber,floor,capacity,rentPerBed?,roomType?,hasBathroom?}` | 201 `{id,message}`; beds created from capacity | 400 missing room/capacity or conflict; 403 denied/archived |
| `DELETE /rooms/:id` | Bearer; superadmin/admin, writable property | Path room ID | `{message}` | 400 active tenant prevents deletion; 403 denied/archived; 404 room missing |
| `GET /properties/:propertyId/tenants` | Bearer; property access required | Query `status=active|checkedout|all`, optional `q` | Array of tenant records joined with room/bed and current-month payment total | 403 access denied |
| `POST /properties/:propertyId/tenants` | Bearer; superadmin/admin, writable property | Tenant fields including `{name,phone,email?,roomId,bedId,rent,deposit?,joinedDate,idType?,idDetail?,emergencyName?,emergencyPhone?,shareContact?,createPortalAccount?}` | 201 `{id,message}` | 400 missing required fields or occupied bed; 403 denied/archived; 404 room outside property |
| `PUT /tenants/:id` | Bearer; superadmin/admin, writable property | Tenant profile fields `{name,phone,email?,rent,deposit?,idType?,idDetail?,emergencyName?,emergencyPhone?,shareContact?}` | `{message}` | 403 denied/archived; 404 tenant missing |
| `POST /tenants/:id/checkout` | Bearer; superadmin/admin, writable property | `{checkoutDate?}` | `{message}`; tenant marked checked out and bed freed | 403 denied/archived; 404 no active tenant |
| `POST /tenants/:id/restore` | Bearer; superadmin/admin, writable property | None | `{message}`; tenant reactivated if original bed is vacant | 400 original bed unavailable; 403 denied/archived; 404 checked-out tenant missing |

Property access is enforced by `verifyPropertyAccess`: superadmin is global, admin can access properties assigned by `properties.admin_id`, tenant can access only its linked tenant property's data. Writes to archived properties are denied for non-superadmin users. Room and tenant IDs are integer path/body values. Tenant creation validates its request and now wraps optional account creation, tenant insertion, and bed occupancy in one SQLite transaction (`backend/tenants.ts`; `backend/index.ts`).

### Rent, payments, expenses and reports

| Method and path | Auth / role | Request | Success response | Explicit errors |
|---|---|---|---|---|
| `GET /properties/:propertyId/payments` | Bearer; property access required | Optional `period=YYYY-MM` | Array of payment records joined with tenant/room/bed | 403 access denied |
| `GET /payments/:id/receipt` | Bearer; property access required | Path payment ID | Payment plus tenant, monthly rent, room, bed, property contact/payment details | 403 access denied; 404 receipt missing |
| `GET /properties/:propertyId/reminders` | Bearer; property access required | Optional `period=YYYY-MM` (defaults current month) | Array of active tenants enriched with `paid_amount`, `balance`, `isFullyPaid`, `whatsappUrl`, `reminderText` | 403 access denied |
| `GET /properties/:propertyId/expenses` | Bearer; property access required | Optional `period=YYYY-MM` | Array of expense rows | 403 access denied |
| `POST /properties/:propertyId/expenses` | Bearer; superadmin/admin, writable property | `{category,amount,date,note}` | 201 `{id,message}` | 400 missing required fields; 403 denied/archived |
| `DELETE /expenses/:id` | Bearer; superadmin/admin, writable property | Path expense ID | `{message}` | 403 denied/archived; 404 expense missing |
| `GET /properties/:propertyId/reports/summary` | Bearer; property access required | Optional `period=YYYY-MM` (defaults current month) | `{period,expectedRent,collectedRent,outstandingRent,totalExpenses,netCashFlow,totalDeposits,totalBeds,occupiedBeds,vacantBeds,occupancyRate,expenseBreakdown:[{category,cat_total}]}` | 403 access denied |

Money fields in these responses are currently numeric rupees (`REAL` in SQLite); the browser displays INR and expects partial payments and current-period totals. Dashboard reads the summary, reminders, complaints and notices; other screens load payment/expense lists by property and month (`src/pages/admin/Dashboard.tsx:42-48`; `src/pages/admin/RentPaymentsView.tsx:39-40`; `src/pages/admin/ExpensesReportsView.tsx:29-30`).

### Complaints and notices

| Method and path | Auth / role | Request | Success response | Explicit errors |
|---|---|---|---|---|
| `GET /properties/:propertyId/complaints` | Bearer; property access required | Path property ID | Array of complaints joined with tenant name/phone and room | 403 access denied |
| `PUT /complaints/:id/status` | Bearer; superadmin/admin, writable property | `{status:"pending"|"in_progress"|"resolved",resolutionNote?}` | `{message}` | 400 invalid status; 403 denied/archived; 404 complaint missing |
| `GET /properties/:propertyId/notices` | Bearer; property access required | Path property ID | Array of notices newest first | 403 access denied |
| `POST /properties/:propertyId/notices` | Bearer; superadmin/admin, writable property | `{title,message,priority?}` | 201 `{id,message}` | 400 missing title/message; 403 denied/archived |
| `DELETE /notices/:id` | Bearer; superadmin/admin, writable property | Path notice ID | `{message}` | 403 denied/archived; 404 notice missing |

### Tenant self-service

| Method and path | Auth / role | Request | Success response | Explicit errors |
|---|---|---|---|---|
| `GET /tenant/me` | Bearer; tenant only | None | Tenant row with room/bed/property/payment details plus `currentPeriod`, `currentMonthPaid`, `currentMonthDue` | 403 non-tenant; 404 tenant record missing |
| `GET /tenant/roommates` | Bearer; tenant only | None | Array `{id,name,bedNumber,phone}` for active same-room roommates | 403 non-tenant; 404 stay missing |
| `GET /tenant/payments` | Bearer; tenant only | None | Array of own payments joined with room/bed/property | 403 non-tenant; 404 stay missing |
| `POST /tenant/complaints` | Bearer; tenant only | `{title,description,category?,priority?}` | 201 `{id,message}` | 400 title/description required; 403 non-tenant; 404 stay missing |
| `GET /tenant/complaints` | Bearer; tenant only | None | Array of own complaints | 403 non-tenant; 404 stay missing |
| `POST /tenant/requests` | Bearer; tenant only | `{request_type,title,description,target_date?}` | 201 `{id,message}` | 400 request type/title/description required; 403 non-tenant; 404 stay missing |
| `GET /tenant/requests` | Bearer; tenant only | None | Array of own stay requests newest first | 403 non-tenant; 404 stay missing |

Tenant data scope is derived from the authenticated user's `tenantId`/user linkage, not a tenant ID supplied by the browser. Roommates are limited to the same room, and a roommate's phone is returned only when that tenant opted in via `share_contact` (empty otherwise; the former fabricated fallback number was removed in Phase 7). Tenant portal currently simulates payment submission in the browser; it does not call a payment-creation API (`src/pages/tenant/TenantPortal.tsx:203-213`).

### Super-admin governance and backup

| Method and path | Auth / role | Request | Success response | Explicit errors |
|---|---|---|---|---|
| `GET /superadmin/admins` | Bearer; superadmin | None | Array of Admin accounts, assignment and permissions; excludes password hash | No route-specific errors |
| `POST /superadmin/admins` | Bearer; superadmin | `{name,email,password,phone?,propertyId?,permissions?}` | 201 `{id,message}` | 400 missing fields; 404 property missing; 409 email exists |
| `PUT /superadmin/admins/:id` | Bearer; superadmin | Partial `{name?,phone?,propertyId?,permissions?}` | `{message}` | 404 Admin or selected property missing |
| `POST /superadmin/admins/:id/status` | Bearer; superadmin | `{isActive}` | `{message}`; deactivation increments token version and unassigns property | 404 Admin missing |
| `POST /superadmin/admins/:id/reset-access` | Bearer; superadmin | Optional `{password}`; absent/empty password revokes sessions only | `{message}` | 404 Admin missing |
| `DELETE /superadmin/admins/:id` | Bearer; superadmin | Path Admin ID | `{message}`; unassigns but retains property data | 404 Admin missing |
| `GET /superadmin/admin-requests` | Bearer; superadmin | None | Array of request rows, no password hash | No route-specific errors |
| `POST /superadmin/admin-requests/:id/approve` | Bearer; superadmin | `{propertyId?,permissions?}` | `{id,message}` | 400 already processed; 404 request/property missing; 409 user exists |
| `POST /superadmin/admin-requests/:id/reject` | Bearer; superadmin | `{note?}` | `{message}` | 400 already processed; 404 request missing |
| `GET /backup/export` | Bearer; superadmin/admin; Admin export restricted to assigned properties | Optional query `propertyId` | `.xlsx` binary response with Properties, Rooms, Beds, Tenants, Payments and Expenses sheets | 403 invalid/unassigned property; 401/403 auth errors |

The Admin permission booleans are `canEditRentDeposit`, `canDeleteRecords`, and `canExportBackup` (`backend/auth.ts:9-19`). Since Phase 7 the three flags are enforced by the server: `canDeleteRecords` (room/expense/notice deletion), `canEditRentDeposit` (changing tenant rent/deposit) and `canExportBackup` (backup export). Backup export is generated synchronously in the request via ExcelJS (`backend/index.ts:1772+`).

## Existing tables, columns and indexes

This is the schema declared by `initDb()` in `backend/db.ts:20-212`, including its post-create migrations at `backend/db.ts:215-420`. Types below are SQLite types; `INTEGER PRIMARY KEY AUTOINCREMENT` is abbreviated as `INTEGER PK`.

| Table | Columns |
|---|---|
| `users` | `id INTEGER PK`, `name TEXT NOT NULL`, `email TEXT UNIQUE NOT NULL`, `password_hash TEXT NOT NULL`, `role TEXT NOT NULL` (`superadmin`/`admin`/`tenant`), `phone TEXT`, `is_active INTEGER NOT NULL DEFAULT 1`, `token_version INTEGER NOT NULL DEFAULT 1`, `permissions TEXT`, `created_at TEXT NOT NULL` |
| `properties` | `id INTEGER PK`, `name TEXT NOT NULL`, `address TEXT`, `city TEXT`, `phone TEXT`, `email TEXT`, `upi_id TEXT`, `bank_account_name TEXT`, `bank_account_number TEXT`, `bank_ifsc TEXT`, `status TEXT NOT NULL DEFAULT 'active'` (`active`/`archived`), `admin_id INTEGER`, `created_at TEXT NOT NULL` |
| `rooms` | `id INTEGER PK`, `property_id INTEGER NOT NULL`, `room_number TEXT NOT NULL`, `floor INTEGER DEFAULT 1`, `capacity INTEGER NOT NULL DEFAULT 2`, `rent_per_bed REAL DEFAULT 6000`, `room_type TEXT DEFAULT 'Non-AC'`, `has_bathroom INTEGER DEFAULT 1`, `created_at TEXT NOT NULL` |
| `beds` | `id INTEGER PK`, `room_id INTEGER NOT NULL`, `bed_number TEXT NOT NULL`, `status TEXT DEFAULT 'vacant'` (`vacant`/`occupied`/`maintenance`) |
| `tenants` | `id INTEGER PK`, `user_id INTEGER`, `property_id INTEGER NOT NULL`, `room_id INTEGER NOT NULL`, `bed_id INTEGER NOT NULL`, `name TEXT NOT NULL`, `phone TEXT NOT NULL`, `email TEXT`, `id_type TEXT DEFAULT 'Not recorded'`, `id_detail TEXT`, `emergency_name TEXT`, `emergency_phone TEXT`, `share_contact INTEGER DEFAULT 0`, `rent REAL NOT NULL`, `deposit REAL DEFAULT 0`, `joined_date TEXT NOT NULL`, `checkout_date TEXT`, `status TEXT DEFAULT 'active'` (`active`/`checkedout`), `created_at TEXT NOT NULL` |
| `payments` | `id INTEGER PK`, `property_id INTEGER NOT NULL`, `tenant_id INTEGER NOT NULL`, `period TEXT NOT NULL`, `amount REAL NOT NULL`, `date TEXT NOT NULL`, `method TEXT NOT NULL` (`UPI`/`Cash`/`Bank transfer`/`Cheque`/`Other`), `ref TEXT NOT NULL`, `receipt_no TEXT UNIQUE NOT NULL`, `status TEXT DEFAULT 'paid'`, `created_at TEXT NOT NULL` |
| `expenses` | `id INTEGER PK`, `property_id INTEGER NOT NULL`, `category TEXT NOT NULL`, `amount REAL NOT NULL`, `date TEXT NOT NULL`, `note TEXT NOT NULL`, `created_at TEXT NOT NULL` |
| `complaints` | `id INTEGER PK`, `property_id INTEGER NOT NULL`, `tenant_id INTEGER NOT NULL`, `title TEXT NOT NULL`, `description TEXT NOT NULL`, `category TEXT DEFAULT 'General'`, `priority TEXT DEFAULT 'medium'` (`low`/`medium`/`high`/`urgent`), `status TEXT DEFAULT 'pending'` (`pending`/`in_progress`/`resolved`), `resolution_note TEXT`, `created_at TEXT NOT NULL`, `updated_at TEXT` |
| `notices` | `id INTEGER PK`, `property_id INTEGER NOT NULL`, `title TEXT NOT NULL`, `message TEXT NOT NULL`, `priority TEXT DEFAULT 'normal'`, `created_at TEXT NOT NULL` |
| `stay_requests` | `id INTEGER PK`, `property_id INTEGER NOT NULL`, `tenant_id INTEGER NOT NULL`, `request_type TEXT NOT NULL` (`Bed Change`/`Room Change`/`Visitor`/`Move Out`), `title TEXT NOT NULL`, `description TEXT NOT NULL`, `target_date TEXT`, `status TEXT DEFAULT 'pending'` (`pending`/`in_progress`/`approved`/`rejected`/`completed`), `admin_remark TEXT`, `created_at TEXT NOT NULL`, `updated_at TEXT` |
| `admin_signup_requests` | `id INTEGER PK`, `name TEXT NOT NULL`, `email TEXT UNIQUE NOT NULL`, `phone TEXT NOT NULL`, `password_hash TEXT NOT NULL`, `requested_property_id TEXT`, `status TEXT NOT NULL DEFAULT 'pending'` (`pending`/`approved`/`rejected`), `reviewer_note TEXT`, `assigned_property_id INTEGER`, `created_at TEXT NOT NULL`, `reviewed_at TEXT` |
| `property_sharing_rents` | `id INTEGER PK`, `property_id INTEGER NOT NULL`, `capacity INTEGER NOT NULL` (1–12), `rent_per_bed REAL NOT NULL` (non-negative), `updated_at TEXT NOT NULL` |
| `audit_logs` | `id INTEGER PK`, `user_id INTEGER`, `action TEXT NOT NULL`, `details TEXT`, `ip TEXT`, `created_at TEXT NOT NULL` |

Foreign keys: `properties.admin_id -> users.id` (`SET NULL`); rooms to properties (`CASCADE`); beds to rooms (`CASCADE`); tenants to users (`SET NULL`), properties (`CASCADE`), rooms and beds (default `NO ACTION`); payments to properties and tenants (`CASCADE`); expenses to properties (`CASCADE`); complaints/notices/stay_requests to properties (`CASCADE`), and complaints/stay_requests to tenants (`CASCADE`); signup requests to assigned properties (`SET NULL`); sharing-rent rows to properties (`CASCADE`). `audit_logs.user_id` has no declared foreign key.

Unique constraints: users email; property+room number; room+bed number; payment receipt number; signup request email; property+sharing capacity. Existing indexes: `idx_rooms_property(property_id)`, `idx_beds_room(room_id)`, `idx_tenants_property(property_id)`, `idx_tenants_room(room_id)`, `idx_payments_property(property_id)`, `idx_payments_period(period)`, `idx_expenses_property(property_id)`, `idx_complaints_property(property_id)`, `idx_stay_requests_tenant(tenant_id)`, `idx_stay_requests_property(property_id)`, `idx_sharing_rents_property(property_id)`. Several migration branches can rebuild `users` and `properties` to normalize historical owner/admin schemas. No migration version table exists.

## Current authorization and client-dependent behaviors

- `ROLE_ACCESS_MATRIX.md:3-14` defines tenant own-profile/stay access, Admin access for assigned PGs, and Super Admin platform/property administration; support access to tenant details is restricted. The matrix says an Admin may manage multiple properties (`ROLE_ACCESS_MATRIX.md:16-20`), but current governance enforces one property per Admin: the assignment helper unassigns an Admin from any previous property before assigning a new one (`backend/index.ts:254-259`; `src/pages/superadmin/SuperAdminPortal.tsx:501-503`). The matrix originally said an Admin may manage multiple properties; Phase 7 resolved this by documenting the enforced one-Admin-per-property model (`ROLE_ACCESS_MATRIX.md`).
- Superadmin can read/write the global property and governance surfaces. Admin can read assigned-property data and make most property operations except property creation, property metadata changes, archive/restore and governance. Tenant can read its stay, roommates, payments, complaints and requests; it can create complaints and stay requests.
- `permissions` are returned to the frontend in camelCase and default to all three booleans true; backend behavior must be validated route by route before assuming the booleans are enforced. The server role constraint has no separate staff role.
- Bearer auth is kept in `localStorage` under `staydesk_token`; selected property is kept under `staydesk_active_prop`. `GET /auth/me` restores the session and selected/default property (`src/services/api.ts:22-27,76-82`; `src/context/AuthContext.tsx:23-59,85-104`).
- There is no server logout or refresh endpoint. Logout clears local storage in the browser; invalid session restoration clears the local session. The forgot-password UI explicitly says reset is not connected and does not change the password (`src/context/AuthContext.tsx:85-104`; `src/pages/SignIn.tsx:612`; API routes in `backend/index.ts`).
- Error parsing in the client reads `data.error` first and then `data.message`; it throws a plain `Error` containing that string. Binary backup checks for the ZIP `PK` signature before download (`src/services/api.ts:35-45,521-529`).
- Naming is mixed: property/payment/tenant database fields and many response objects use snake_case (`admin_id`, `bed_id`, `current_month_paid`), while request fields and some enriched response fields use camelCase (`roomId`, `bedId`, `tenantId`, `whatsappUrl`, `currentMonthDue`). Keep compatibility payloads exact until the frontend is migrated.
- Room/tenant/payment/expense/notice/complaint list endpoints currently return unpaginated arrays. Month filters use `period=YYYY-MM`; tenant search uses `q`; tenant status uses `status`.
- Existing screens rely on room bed status and attached tenant name/phone; payment partials and receipt details; current-period reminder calculations; monthly report totals; complaint status/resolution; tenant's room/property/payment details and same-room roommate listing; and Super Admin portfolio/admin approval fields. The tenant portal also contains mock fallback complaint/request records and simulates payment locally, rather than exercising a server payment endpoint (`src/pages/tenant/TenantPortal.tsx:108-177,208-223`).

## Proposed PostgreSQL model

The following is a design inventory for the next phase, not a claim that migrations have been written.

| Domain | Proposed tables and purpose |
|---|---|
| Identity and realms | `users` (PG App identities and credentials), `memberships` (organization and role scope), `platform_users` (separate SaaS Provider identity realm), `refresh_tokens` (hashed rotating tokens/families/device metadata), `password_reset_tokens`, `invitations`, `device_tokens` |
| Organization and authorization | `organizations` (PG owner account boundary), `role_permissions`/policy catalog, `feature_flags`, `plans`, `subscriptions` |
| Property and occupancy | `properties`, `rooms`, `beds`, `tenants`, `stays` (historical/date-bounded occupancy; one active occupant per bed) |
| Billing and operations | `rent_invoices` (unique tenant/month), `payments`, `expenses`, `complaints`, `complaint_status_history`, `complaint_comments`, `notices` |
| Files and communications | `files` (storage metadata), `notifications`, `device_tokens`; push sender and file storage remain behind interfaces |
| Reliability and audit | `audit_logs` (append-only monthly partitions), `idempotency_keys`, webhook-event ledger if a payment gateway is connected, pg-boss job tables |

All owner-owned records should carry `organization_id`, use UUID primary keys, and have `created_at`/`updated_at` timestamps. Store monetary amounts as integer paise with ISO currency. Keep payment partitioning contingent on measured volume; monthly audit partitioning is required by the target. Tenant reads must be constrained to their own tenant record; organization-scoped routes use both application filters and RLS.

### Proposed API namespaces

Canonical routes are versioned under `/api/v1`; existing `/api/...` paths remain temporary compatibility aliases, keeping their legacy request/response/error shapes for the existing website.

| Namespace and surface | Proposed route groups |
|---|---|
| Shared and auth (PG App unless platform path) | `/auth/*` (login, refresh, logout, logout-all, switch-context, password change/forgot/reset), `/me`, `/me/bootstrap`, `/app-config`, `/devices`, `/files`, `/notifications`, `/health/{live,ready,version}` |
| PG App owner/admin | `/properties`, `/rooms`, `/beds`, `/tenants`, `/stays`, `/billing/{invoices,payments}`, `/expenses`, `/complaints`, `/notices`, `/reports`, `/exports`, `/settings`; enforce organization membership and permission policy |
| PG App tenant | `/me/stay`, `/me/invoices`, `/me/payments`, `/me/complaints` (create/comment), `/me/notices`, `/me/profile`, `/me/documents`; resolve tenant scope from authenticated identity |
| SaaS Provider platform | `/platform/auth/*`, `/platform/organizations`, `/platform/plans`, `/platform/subscriptions`, `/platform/metrics`, `/platform/support-lookups`, `/platform/feature-flags`; require platform audience and audited access |

New API capabilities absent from the legacy contract: pagination with signed keyset cursors, `updated_since` delta fetch, ETags, idempotency keys for writes, bootstrap/app config, token context switching, device registration, file pre-signed URLs, async export jobs and distinct app/platform JWT audiences.

## Interim file-backed development decision

- The project contained no `.db`, SQLite, CSV, JSON, or Excel data file. Per the user's direction, `backend/data/staydesk.db` was created from the existing `backend/seed.ts` demo dataset. It is ignored by `.gitignore`; the seed script is the reproducible source for this local data. This file contains generated demo records, not recovered production records.
- PostgreSQL is deferred at the user's request. The interim app uses Node's built-in `node:sqlite` and `DB_PATH` (default `backend/data/staydesk.db`) so the current API can be developed and exercised without PostgreSQL. SQLite has no row-level security or table partitioning; those requirements remain pending, not simulated.
- `.env.example` now documents the interim settings. A local `.env` is still absent, so the API requires `JWT_SECRET` to be supplied before startup. Its value must be generated locally and must not be pasted into chat. `.env.production` was not opened.
- The legacy Express API remains in place for frontend compatibility. Typed SQLite repository functions now cover read-only route data access, including authentication context, property and tenant reads, receipts, notices, signup/admin queues, and backup export datasets. Remaining inline `SELECT` statements are write-workflow validation, authorization, or mutation precondition checks. Composite indexes support tenant, payment, expense, and complaint query patterns. API modularization and the target production API are not complete.
- SQLite `EXPLAIN QUERY PLAN` confirms indexed filtering for payments (`idx_payments_property_period_tenant`), complaints (`idx_complaints_property_status_created`), ledger payments, and bed date checks. Expense period filtering uses `strftime` on `date`, so SQLite uses the composite index for `property_id` but not a date-range lookup.
- Backend source, tests, and local SQLite data are grouped under `backend/`; root package scripts and TypeScript configuration point to that folder. `npm test` passes 53 tests (unit plus a black-box API integration suite), `npx tsc --noEmit` passes, and `npm run build:client` passes. Phases 5-8 are complete: the API is modular (`backend/app.ts`, `backend/http/`, `backend/routes/`), sign-in is throttled, password change/reset and tenant payment submission with admin verification exist (see PHASES.md for details). New endpoints since this document's contract tables: `POST /auth/change-password`, `POST /tenants/:id/reset-password`, `POST /tenant/payments`, `POST /properties/:propertyId/payments`, `PUT /payments/:id/review`, `GET /health/ready`. Payments gained `pending`/`rejected` statuses and review columns; only `paid` rows count toward totals. Phase 7 resolved the role-matrix mismatches (see `ROLE_ACCESS_MATRIX.md`). No PostgreSQL migrations, RLS, data transfer, production deployment, or load test ran; only Phase 9 remains.

The client map, legacy contract, existing schema inventory, and target PostgreSQL model above remain the baseline. The temporary SQLite implementation should be replaced by PostgreSQL before production; money remains stored as legacy `REAL` rupees in this interim database.
