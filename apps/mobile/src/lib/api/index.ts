import { createApiClient } from '@staydesk/api-client';
import { request, download, getRefreshToken, storeSession, clearStoredSession } from './client';

export const {
  authApi,
  propertiesApi,
  roomsApi,
  tenantsApi,
  paymentsApi,
  financeApi,
  communicationsApi,
  tenantPortalApi,
  superAdminApi,
  onboardingApi,
  backupApi,
} = createApiClient({ request, download, getRefreshToken, storeSession, clearStoredSession });
