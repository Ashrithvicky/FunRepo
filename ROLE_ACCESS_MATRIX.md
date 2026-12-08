# StayDesk role access matrix

| Capability | User / Tenant | Admin / PG manager | Super Admin |
|---|---|---|---|
| View own profile and stay | Yes | Only if separately a tenant | Only for audited support need |
| View roommate names | Same room only | For assigned PGs | Restricted support access |
| View roommate phone | Only with explicit sharing consent | For legitimate PG operations | Restricted and audited |
| View ID / emergency contacts | Own details only where required | For assigned PGs and legitimate need | Restricted and audited |
| Manage rooms / beds | No | Assigned properties | Platform/property administration |
| Manage tenants | No | Assigned properties | Account/property support only |
| Record rent / deposits / expenses | No | Assigned properties | No routine changes; audited support only |
| View rent / cash-flow reports | Own balance only | Assigned properties | Aggregate platform metrics by default |
| Create PG properties | No | No, unless explicitly delegated | Yes |
| Assign admins to properties | No | No | Yes |
| Manage platform roles/settings | No | No | Yes |

## Multi-property ownership

Product decision (Phase 7): each property has at most one assigned Admin and each Admin manages at most one property. The server enforces this when assigning (`backend/admins.ts`) and the Super Admin console reflects it. Supporting one Admin across several properties is a future product change that must be explicitly approved; it is not current behavior. Store each property's data with a `property_id`; rooms, tenant allocations, rent payments, expenses and receipts must inherit or reference that property. Every backend query must verify the signed-in admin is assigned to that property. The property selector in the UI is not a security boundary.

## Enforced behavior (Phase 7)

- Tenants only see their own stay, payments and receipts, their property's notices, and active roommates' names; a roommate's phone is shown only if that roommate opted in to contact sharing.
- Tenant access ends at checkout and returns if the stay is restored.
- Admin flags `canDeleteRecords`, `canEditRentDeposit` and `canExportBackup` are enforced on the server.
- Super Admin access to tenant-level data, complaint changes and exports is audit-logged.

## Production authentication requirements

- Use a real identity provider or secure backend authentication.
- Enforce roles and property membership on the server for every request.
- Tenant portal must use the authenticated tenant ID from the server session, never a tenant ID supplied by the browser.
- Store passwords only as secure password hashes if you manage credentials yourself; never store plain-text passwords.
- Provide logout/session expiry, account recovery, audit logging for sensitive access, and a process for removing access when tenants check out.
