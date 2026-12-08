# StayDesk Mobile (`apps/mobile`)

Expo (React Native + TypeScript) single app for all three roles. It is intended to replace the React + Vite web client, which remains available for now, and talks to the existing `/api/v1` backend (see `../../API.md`).

## Stack

- Expo SDK 58, React Native 0.88, TypeScript (strict), Expo Router (file-based routes in `src/app`)
- TanStack Query for server state; no global store needed
- `expo-secure-store` for tokens (Keychain / Keystore; `localStorage` only on web preview)
- Auth: short-lived access token + rotating refresh token, transparent refresh/retry (`src/lib/api/client.ts`)
- `Idempotency-Key` on payment, expense, notice, complaint and stay-request submits
- Ionicons, `expo-clipboard`, `expo-file-system` + `expo-sharing` (Excel backup), `expo-haptics`

## Screens by role

| Role | Tabs | Also reachable |
|---|---|---|
| Tenant | Home (dues, pay rent), Payments, Tickets, Requests, More | Notices, Roommates, Rent Ledger, Receipt, Account |
| Admin | Dashboard, Tenants, Rent (verify/record), More | Rooms & Beds, Reminders (WhatsApp), Expenses, Tickets, Stay Requests, Notices, Backup, Receipt, Account |
| Super Admin | Same as Admin + Portfolio (properties, sharing rents, archive) with a property switcher | Admins, Admin requests, Account deletion reviews, Audit log |

Admin permission flags (`canEditRentDeposit`, `canDeleteRecords`, `canExportBackup`) and archived-property read-only mode are reflected in the UI; the server remains the authority.
Staff can approve or reject stay requests with a tenant-visible remark. A decision does not change occupancy or check a tenant out.
Profile editing updates name and phone; email changes are not yet available. The ledger displays historical rent as an estimate based on the current rent.
Tenants and admins can request account-deletion review from their profile; Super Admins can record a decision. No account or data is deleted by this workflow.

## Run

```bash
# 1. API (from the repo root, see README.md)
npm install
npm run dev:server
# 2. App (in a separate terminal, from the repo root)
npm start --workspace staydesk-mobile  # press a / i / w, or scan the QR code with Expo Go
```

Set `EXPO_PUBLIC_API_URL` (see `.env.example`) when not using an emulator on the same machine.

Demo logins (seeded when `SEED_DEMO_DATA=true`): see the root README.

## Checks

```bash
npm run typecheck --workspace staydesk-mobile
npm run lint --workspace staydesk-mobile
npm test            # from the repo root: vitest covers src/lib/*.test.ts
```

## Layout

```
src/app          routes: (staff) and (tenant) tab groups, manage/*, super/*, tenant-area/*, receipt/[id]
src/components   ui kit, sheets (bottom-sheet forms), shared lists
src/lib          native API transport, shared-client wiring, formatting
src/hooks        query hooks, useAction (write + toast + invalidate), useResetOnChange
src/auth         AuthProvider (session bootstrap, active property)
```

API endpoints and domain types are shared from `../../packages/api-client` and `../../packages/shared` through the root npm workspace.

## Building a test APK on Windows

Long Windows paths break the native (CMake/Ninja) build, so build from a short, non-OneDrive folder:
copy `apps/mobile` and `packages/*` to e.g. `C:\sd`, point the two `@staydesk/*` dependencies at
`file:../packages/...`, run `npm install --install-links`, `npx expo prebuild --platform android`,
set `buildStagingDirectory = file("C:/b")` under `externalNativeBuild.cmake` in
`android/app/build.gradle`, then `gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a`.
Set `EXPO_PUBLIC_API_URL` to an API your phone can reach and `ALLOW_CLEARTEXT=1` only for plain-HTTP test
APKs. Release builds from this flow are signed with the debug key, which is fine for testing only.

## Known gaps

See "Phase 9b" in `../../PHASES.md`. Dark mode follows the device setting when the app starts, push
delivery needs Firebase and an EAS project ID, and Maestro flows in `.maestro/` still need a device to run.
