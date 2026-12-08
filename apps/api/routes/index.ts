import type { Router } from 'express';
import { registerHealthRoutes } from './health.routes.ts';
import { registerAuthRoutes } from './auth.routes.ts';
import { registerPropertyRoutes } from './properties.routes.ts';
import { registerRoomRoutes } from './rooms.routes.ts';
import { registerTenantRoutes } from './tenants.routes.ts';
import { registerPaymentRoutes } from './payments.routes.ts';
import { registerFinanceRoutes } from './finance.routes.ts';
import { registerCommunicationRoutes } from './communications.routes.ts';
import { registerTenantPortalRoutes } from './tenantPortal.routes.ts';
import { registerSuperadminRoutes } from './superadmin.routes.ts';
import { registerBackupRoutes } from './backup.routes.ts';
import { registerDeletionRoutes } from './deletion.routes.ts';
import { registerInvitationRoutes } from './invitations.routes.ts';
import { registerApplicationRoutes } from './applications.routes.ts';
import { registerOperatorRoutes } from './operator.routes.ts';
import { registerAccountRoutes } from './account.routes.ts';
import { authenticateToken } from '../auth.ts';
import { idempotency } from '../http/idempotency.ts';

// Tenant creation is deliberately absent: its response carries a one-time temporary password.
const IDEMPOTENT_POST_PATHS = [
  '/tenant/payments',
  '/tenant/complaints',
  '/tenant/requests',
  '/properties/:propertyId/payments',
  '/properties/:propertyId/expenses',
  '/properties/:propertyId/notices',
];

export function registerAllRoutes(api: Router): void {
  api.post(IDEMPOTENT_POST_PATHS, authenticateToken, idempotency);
  registerHealthRoutes(api);
  registerAuthRoutes(api);
  registerPropertyRoutes(api);
  registerRoomRoutes(api);
  registerTenantRoutes(api);
  registerPaymentRoutes(api);
  registerFinanceRoutes(api);
  registerCommunicationRoutes(api);
  registerTenantPortalRoutes(api);
  registerSuperadminRoutes(api);
  registerBackupRoutes(api);
  registerDeletionRoutes(api);
  registerInvitationRoutes(api);
  registerApplicationRoutes(api);
  registerOperatorRoutes(api);
  registerAccountRoutes(api);
}
