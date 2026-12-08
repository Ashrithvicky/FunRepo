import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
  communicationsApi,
  financeApi,
  paymentsApi,
  propertiesApi,
  roomsApi,
  superAdminApi,
  tenantPortalApi,
  tenantsApi,
} from '../lib/api';

// Every property-scoped key starts with ['property', id] so one invalidation refreshes a property.
export const propertyKey = (propertyId: number | undefined) => ['property', propertyId] as const;

const enabled = (id: number | undefined) => ({ enabled: id !== undefined });

export const useRooms = (pid?: number) =>
  useQuery({ queryKey: [...propertyKey(pid), 'rooms'], queryFn: () => roomsApi.list(pid!), ...enabled(pid) });

export const useTenants = (pid?: number, status?: 'active' | 'checkedout', q?: string) =>
  useQuery({
    queryKey: [...propertyKey(pid), 'tenants', status ?? 'all', q ?? ''],
    queryFn: () => tenantsApi.list(pid!, status, q),
    placeholderData: keepPreviousData,
    ...enabled(pid),
  });

export const usePayments = (pid?: number, period?: string) =>
  useQuery({ queryKey: [...propertyKey(pid), 'payments', period ?? 'all'], queryFn: () => paymentsApi.list(pid!, period), ...enabled(pid) });

export const useReminders = (pid?: number, period?: string) =>
  useQuery({ queryKey: [...propertyKey(pid), 'reminders', period], queryFn: () => financeApi.reminders(pid!, period), ...enabled(pid) });

export const useSummary = (pid?: number, period?: string) =>
  useQuery({ queryKey: [...propertyKey(pid), 'summary', period], queryFn: () => financeApi.summary(pid!, period), ...enabled(pid) });

export const useExpenses = (pid?: number, period?: string) =>
  useQuery({ queryKey: [...propertyKey(pid), 'expenses', period ?? 'all'], queryFn: () => financeApi.expenses(pid!, period), ...enabled(pid) });

export const useComplaints = (pid?: number) =>
  useQuery({ queryKey: [...propertyKey(pid), 'complaints'], queryFn: () => communicationsApi.complaints(pid!), ...enabled(pid) });

export const useStaffStayRequests = (pid?: number) =>
  useQuery({ queryKey: [...propertyKey(pid), 'stay-requests'], queryFn: () => communicationsApi.stayRequests(pid!), ...enabled(pid) });

export const useNotices = (pid?: number) =>
  useQuery({ queryKey: [...propertyKey(pid), 'notices'], queryFn: () => communicationsApi.notices(pid!), ...enabled(pid) });

export const usePortfolio = () => useQuery({ queryKey: ['properties'], queryFn: propertiesApi.list });

export const useTenantStay = () => useQuery({ queryKey: ['tenant', 'me'], queryFn: tenantPortalApi.me });
export const useRoommates = () => useQuery({ queryKey: ['tenant', 'roommates'], queryFn: tenantPortalApi.roommates });
export const useTenantPayments = () => useQuery({ queryKey: ['tenant', 'payments'], queryFn: tenantPortalApi.payments });
export const useTenantLedger = (fromPeriod: string, toPeriod: string) =>
  useQuery({ queryKey: ['tenant', 'ledger', fromPeriod, toPeriod], queryFn: () => tenantPortalApi.ledger(fromPeriod, toPeriod) });
export const useTenantComplaints = () => useQuery({ queryKey: ['tenant', 'complaints'], queryFn: tenantPortalApi.complaints });
export const useTenantRequests = () => useQuery({ queryKey: ['tenant', 'requests'], queryFn: tenantPortalApi.requests });

export const useAdmins = () => useQuery({ queryKey: ['superadmin', 'admins'], queryFn: superAdminApi.admins });
export const useSignupRequests = () => useQuery({ queryKey: ['superadmin', 'requests'], queryFn: superAdminApi.signupRequests });
