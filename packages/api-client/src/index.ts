import type {
  AccountDeletionRequest,
  ApplicationPlacement,
  TenantApplication,
  TenantApplicationInput,
  TenantInvitation,
  NewTenantInvitation,
  AccountDeletionReview,
  AdminAccount,
  AdminPermissions,
  AdminSignupRequest,
  AuditLogEntry,
  Complaint,
  ComplaintStatus,
  Expense,
  FinancialSummary,
  MeResponse,
  MessageResponse,
  NewTenantInput,
  Notice,
  Page,
  Payment,
  PaymentMethod,
  Property,
  PropertyInput,
  Receipt,
  ReminderTenant,
  Room,
  RoomInput,
  Roommate,
  SharingRentItem,
  SignInResponse,
  StayRequest,
  StayRequestType,
  StaffStayRequest,
  Tenant,
  TenantInput,
  TenantStay,
  SessionTokens,
} from '@staydesk/shared/types';

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | undefined | null>;
  auth?: boolean;
  idempotencyKey?: string;
}

export interface ApiTransport {
  request: <T>(path: string, options?: RequestOptions) => Promise<T>;
  download: (path: string, query?: RequestOptions['query']) => Promise<Response>;
  getRefreshToken: () => string | null;
  storeSession: (tokens: Partial<SessionTokens>) => Promise<void>;
  clearStoredSession: () => Promise<void>;
}

export function createApiClient({ request, download, getRefreshToken, storeSession, clearStoredSession }: ApiTransport) {

  const json = <T>(path: string, method: 'POST' | 'PUT' | 'DELETE', body?: unknown, idempotencyKey?: string) =>
    request<T>(path, { method, body, idempotencyKey });

  const authApi = {
    async signIn(email: string, password: string): Promise<SignInResponse> {
      const data = await request<SignInResponse>('/auth/sign-in', { method: 'POST', auth: false, body: { email, password } });
      await storeSession(data);
      return data;
    },

    async logout(): Promise<void> {
      const refreshToken = getRefreshToken();
      try {
        if (refreshToken) await request('/auth/logout', { method: 'POST', auth: false, body: { refreshToken } });
      } catch {
        // Best effort: the local sign-out proceeds regardless.
      }
      await clearStoredSession();
    },

    async logoutAll(): Promise<void> {
      await json<MessageResponse>('/auth/logout-all', 'POST');
      await clearStoredSession();
    },

    me: () => request<MeResponse>('/auth/me'),
    updateProfile: (data: { name: string; phone: string }) => json<MessageResponse>('/auth/profile', 'PUT', data),
    deletionRequests: () => request<AccountDeletionRequest[]>('/auth/deletion-requests'),
    requestDeletion: (reason: string) => json<{ id: number; message: string }>('/auth/deletion-requests', 'POST', { reason }),

    async changePassword(currentPassword: string, newPassword: string): Promise<MessageResponse> {
      const data = await json<SessionTokens & MessageResponse>('/auth/change-password', 'POST', { currentPassword, newPassword });
      await storeSession(data);
      return data;
    },

    adminSignup: (data: { name: string; email: string; phone: string; password: string; requestedPropertyId?: string }) =>
      request<{ id: number; message: string }>('/auth/admin-signup', { method: 'POST', auth: false, body: data }),
    forgotPassword: (email: string) =>
      request<MessageResponse>('/auth/forgot-password', { method: 'POST', auth: false, body: { email } }),
    resetPassword: (email: string, code: string, newPassword: string) =>
      request<MessageResponse>('/auth/reset-password', { method: 'POST', auth: false, body: { email, code, newPassword } }),
    registerPushToken: (token: string, platform: 'android' | 'ios') =>
      json<MessageResponse>('/auth/push-token', 'POST', { token, platform }),
    removePushToken: (token: string) => json<MessageResponse>('/auth/push-token', 'DELETE', { token }),
  };

  const propertiesApi = {
    list: () => request<Property[]>('/properties'),
    create: (data: PropertyInput) => json<{ id: number; message: string }>('/properties', 'POST', data),
    update: (id: number, data: PropertyInput) => json<MessageResponse>(`/properties/${id}`, 'PUT', data),
    archive: (id: number) => json<MessageResponse>(`/properties/${id}/archive`, 'POST'),
    restore: (id: number) => json<MessageResponse>(`/properties/${id}/restore`, 'POST'),
    sharingRents: (id: number) => request<SharingRentItem[]>(`/superadmin/properties/${id}/sharing-rents`),
    updateSharingRents: (id: number, rates: { capacity: number; rentPerBed: number }[]) =>
      json<{ sharing_rents: SharingRentItem[]; message: string }>(`/superadmin/properties/${id}/sharing-rents`, 'PUT', { rates }),
  };

  const roomsApi = {
    list: (propertyId: number) => request<Room[]>(`/properties/${propertyId}/rooms`),
    create: (propertyId: number, data: RoomInput) => json<{ id: number; message: string }>(`/properties/${propertyId}/rooms`, 'POST', data),
    remove: (id: number) => json<MessageResponse>(`/rooms/${id}`, 'DELETE'),
  };

  const tenantsApi = {
    list: (propertyId: number, status?: 'active' | 'checkedout', q?: string) =>
      request<Tenant[]>(`/properties/${propertyId}/tenants`, { query: { status, q: q?.trim() } }),
    create: (propertyId: number, data: NewTenantInput) =>
      json<{ id: number; message: string; temporaryPassword?: string }>(`/properties/${propertyId}/tenants`, 'POST', data),
    update: (id: number, data: TenantInput) => json<MessageResponse>(`/tenants/${id}`, 'PUT', data),
    checkout: (id: number, checkoutDate?: string) => json<MessageResponse>(`/tenants/${id}/checkout`, 'POST', { checkoutDate }),
    restore: (id: number) => json<MessageResponse>(`/tenants/${id}/restore`, 'POST'),
    resetPassword: (id: number) => json<{ temporaryPassword: string; message: string }>(`/tenants/${id}/reset-password`, 'POST'),
  };

  const paymentsApi = {
    list: (propertyId: number, period?: string) => request<Payment[]>(`/properties/${propertyId}/payments`, { query: { period } }),
    record: (
      propertyId: number,
      data: { tenantId: number; period: string; amount: number; method: PaymentMethod; ref: string; date?: string },
      idempotencyKey: string,
    ) => json<{ id: number; receipt_no: string; message: string }>(`/properties/${propertyId}/payments`, 'POST', data, idempotencyKey),
    review: (id: number, decision: 'approve' | 'reject', note?: string) =>
      json<{ status: string; receipt_no?: string; message: string }>(`/payments/${id}/review`, 'PUT', { decision, note }),
    receipt: (id: number) => request<Receipt>(`/payments/${id}/receipt`),
  };

  const financeApi = {
    reminders: (propertyId: number, period?: string) => request<ReminderTenant[]>(`/properties/${propertyId}/reminders`, { query: { period } }),
    summary: (propertyId: number, period?: string) => request<FinancialSummary>(`/properties/${propertyId}/reports/summary`, { query: { period } }),
    expenses: (propertyId: number, period?: string) => request<Expense[]>(`/properties/${propertyId}/expenses`, { query: { period } }),
    addExpense: (propertyId: number, data: { category: string; amount: number; date: string; note: string }, idempotencyKey: string) =>
      json<{ id: number; message: string }>(`/properties/${propertyId}/expenses`, 'POST', data, idempotencyKey),
    removeExpense: (id: number) => json<MessageResponse>(`/expenses/${id}`, 'DELETE'),
  };

  const communicationsApi = {
    complaints: (propertyId: number) => request<Complaint[]>(`/properties/${propertyId}/complaints`),
    updateComplaint: (id: number, status: ComplaintStatus, resolutionNote?: string) =>
      json<MessageResponse>(`/complaints/${id}/status`, 'PUT', { status, resolutionNote }),
    stayRequests: (propertyId: number) => request<StaffStayRequest[]>(`/properties/${propertyId}/stay-requests`),
    reviewStayRequest: (id: number, decision: 'approve' | 'reject', remark: string) =>
      json<MessageResponse>(`/stay-requests/${id}/review`, 'PUT', { decision, remark }),
    notices: (propertyId: number) => request<Notice[]>(`/properties/${propertyId}/notices`),
    addNotice: (propertyId: number, data: { title: string; message: string; priority: string }, idempotencyKey: string) =>
      json<{ id: number; message: string }>(`/properties/${propertyId}/notices`, 'POST', data, idempotencyKey),
    removeNotice: (id: number) => json<MessageResponse>(`/notices/${id}`, 'DELETE'),
  };

  const tenantPortalApi = {
    me: () => request<TenantStay>('/tenant/me'),
    roommates: () => request<Roommate[]>('/tenant/roommates'),
    payments: () => request<Payment[]>('/tenant/payments'),
    ledger: (fromPeriod: string, toPeriod: string) =>
      request<{ period: string; rentDue: number; paid: number; balance: number }[]>('/tenant/ledger', { query: { fromPeriod, toPeriod } }),
    submitPayment: (data: { amount: number; ref: string; method?: PaymentMethod; period?: string }, idempotencyKey: string) =>
      json<{ id: number; status: string; message: string }>('/tenant/payments', 'POST', data, idempotencyKey),
    complaints: () => request<Complaint[]>('/tenant/complaints'),
    submitComplaint: (data: { title: string; description: string; category?: string; priority?: string }, idempotencyKey: string) =>
      json<{ id: number; message: string }>('/tenant/complaints', 'POST', data, idempotencyKey),
    requests: () => request<StayRequest[]>('/tenant/requests'),
    submitRequest: (
      data: { request_type: StayRequestType; title: string; description: string; target_date?: string },
      idempotencyKey: string,
    ) => json<{ id: number; message: string }>('/tenant/requests', 'POST', data, idempotencyKey),
  };

  const superAdminApi = {
    deletionRequests: () => request<AccountDeletionReview[]>('/superadmin/deletion-requests'),
    reviewDeletionRequest: (id: number, decision: 'approve' | 'reject', note: string) =>
      json<MessageResponse>(`/superadmin/deletion-requests/${id}/review`, 'PUT', { decision, note }),
    admins: () => request<AdminAccount[]>('/superadmin/admins'),
    createAdmin: (data: {
      name: string;
      email: string;
      phone?: string;
      password: string;
      propertyId?: number | null;
      permissions?: AdminPermissions;
    }) => json<{ id: number; message: string }>('/superadmin/admins', 'POST', data),
    updateAdmin: (id: number, data: { name?: string; phone?: string; propertyId?: number | null; permissions?: AdminPermissions }) =>
      json<MessageResponse>(`/superadmin/admins/${id}`, 'PUT', data),
    setAdminActive: (id: number, isActive: boolean) => json<MessageResponse>(`/superadmin/admins/${id}/status`, 'POST', { isActive }),
    resetAdminAccess: (id: number, password?: string) =>
      json<MessageResponse>(`/superadmin/admins/${id}/reset-access`, 'POST', password ? { password } : {}),
    removeAdmin: (id: number) => json<MessageResponse>(`/superadmin/admins/${id}`, 'DELETE'),
    signupRequests: () => request<AdminSignupRequest[]>('/superadmin/admin-requests'),
    approveRequest: (id: number, data: { propertyId?: number | null; permissions?: AdminPermissions }) =>
      json<{ id: number; message: string }>(`/superadmin/admin-requests/${id}/approve`, 'POST', data),
    rejectRequest: (id: number, note?: string) => json<MessageResponse>(`/superadmin/admin-requests/${id}/reject`, 'POST', note ? { note } : {}),
    auditLogs: (query: { limit?: number; cursor?: string; action?: string }) =>
      request<Page<AuditLogEntry>>('/superadmin/audit-logs', { query }),
  };

  const onboardingApi = {
    apply: (data: TenantApplicationInput) =>
      request<{ id: number; emailSent: boolean; message: string }>('/public/tenant-applications', { method: 'POST', auth: false, body: data }),
    verifyEmail: (code: string) =>
      request<MessageResponse>('/public/tenant-applications/verify-email', { method: 'POST', auth: false, body: { code } }),
    resendVerification: (email: string) =>
      request<MessageResponse>('/public/tenant-applications/resend-verification', { method: 'POST', auth: false, body: { email } }),
    invitations: (propertyId: number) => request<TenantInvitation[]>(`/properties/${propertyId}/tenant-invitations`),
    createInvitation: (propertyId: number) => json<NewTenantInvitation>(`/properties/${propertyId}/tenant-invitations`, 'POST'),
    revokeInvitation: (propertyId: number, id: number) =>
      json<MessageResponse>(`/properties/${propertyId}/tenant-invitations/${id}`, 'DELETE'),
    applications: (propertyId: number) => request<TenantApplication[]>(`/properties/${propertyId}/tenant-applications`),
    verifyIdentity: (propertyId: number, id: number) =>
      json<MessageResponse>(`/properties/${propertyId}/tenant-applications/${id}/verify-identity`, 'POST'),
    approveApplication: (propertyId: number, id: number, placement: ApplicationPlacement) =>
      json<{ tenantId: number; bedNumber: string; message: string }>(`/properties/${propertyId}/tenant-applications/${id}/approve`, 'POST', placement),
    rejectApplication: (propertyId: number, id: number, note: string) =>
      json<MessageResponse>(`/properties/${propertyId}/tenant-applications/${id}/reject`, 'POST', { note }),
  };

  const backupApi = {
    export: (propertyId?: number) => download('/backup/export', { propertyId }),
  };

  return { authApi, propertiesApi, roomsApi, tenantsApi, paymentsApi, financeApi, communicationsApi, tenantPortalApi, superAdminApi, onboardingApi, backupApi };
}
