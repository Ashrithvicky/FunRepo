import {
  User,
  Property,
  Room,
  Tenant,
  Payment,
  ReminderTenant,
  Expense,
  FinancialSummary,
  Complaint,
  Notice,
  StayRequest,
  AdminPermissions,
  AdminAccount,
  AdminSignupRequest,
  SharingRentItem,
} from '../types';

// In Capacitor (Android/iOS APK), relative "/api" won't work because
// the app is loaded from a file:// origin. Set VITE_API_URL to your
// backend's full URL (e.g. https://your-service.onrender.com/api).
// When frontend + backend run on the same Render Web Service (or local Vite proxy),
// default to relative "/api" and ignore any unconfigured placeholder value.
const rawEnvApiUrl = ((import.meta.env.VITE_API_URL as string) || '').trim().replace(/\/+$/, '');
const API_BASE =
  rawEnvApiUrl && !rawEnvApiUrl.includes('your-backend.onrender.com')
    ? rawEnvApiUrl
    : '/api';

function getAuthHeader(): Record<string, string> {
  const token = localStorage.getItem('staydesk_token');
  return token ? { Authorization: `Bearer ${token}` } : {};
}

const nativeFetch = window.fetch.bind(window);
let refreshInFlight: Promise<boolean> | null = null;

function storeTokens(data: { token?: string; refreshToken?: string }) {
  if (data.token) localStorage.setItem('staydesk_token', data.token);
  if (data.refreshToken) localStorage.setItem('staydesk_refresh', data.refreshToken);
}

function clearSession() {
  localStorage.removeItem('staydesk_token');
  localStorage.removeItem('staydesk_refresh');
  window.dispatchEvent(new Event('staydesk:session-expired'));
}

// One refresh at a time; concurrent expired requests share the same attempt.
function refreshSession(): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      const refreshToken = localStorage.getItem('staydesk_refresh');
      if (!refreshToken) return false;
      try {
        const res = await nativeFetch(`${API_BASE}/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken }),
        });
        if (!res.ok) return false;
        storeTokens(await res.json());
        return true;
      } catch {
        return false;
      }
    })().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

// Shadows the global fetch for this module: renews an expired access token once and retries.
async function fetch(input: string, init: RequestInit = {}): Promise<Response> {
  const res = await nativeFetch(input, init);
  if (res.status !== 401 || !localStorage.getItem('staydesk_refresh')) return res;

  let code: string | undefined;
  try {
    code = (await res.clone().json()).code;
  } catch {
    return res;
  }
  if (code !== 'token_expired') return res;

  if (!(await refreshSession())) {
    clearSession();
    return res;
  }
  const headers = new Headers(init.headers);
  const authorization = getAuthHeader().Authorization;
  if (authorization) headers.set('Authorization', authorization);
  return nativeFetch(input, { ...init, headers });
}

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let errMessage = 'Request failed';
    try {
      const data = await res.json();
      errMessage = data.error || data.message || errMessage;
    } catch {
      errMessage = `HTTP error ${res.status}`;
    }
    throw new Error(errMessage);
  }
  return res.json();
}

export const api = {
  // Auth
  async signIn(
    email: string,
    password: string
  ): Promise<{ token: string; refreshToken: string; expiresIn: number; user: User }> {
    const requestOptions: RequestInit = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    };
    const res = await fetch(`${API_BASE}/auth/sign-in`, requestOptions);
    const data = await handleResponse<{ token: string; refreshToken: string; expiresIn: number; user: User }>(res);
    if (data.refreshToken) localStorage.setItem('staydesk_refresh', data.refreshToken);
    return data;
  },

  async logout(): Promise<void> {
    const refreshToken = localStorage.getItem('staydesk_refresh');
    if (!refreshToken) return;
    try {
      await nativeFetch(`${API_BASE}/auth/logout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
    } catch {
      // Best effort: local sign-out proceeds regardless.
    }
  },

  async logoutAll(): Promise<{ message: string }> {
    const res = await fetch(`${API_BASE}/auth/logout-all`, {
      method: 'POST',
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async submitAdminSignupRequest(data: {
    name: string;
    email: string;
    phone: string;
    password: string;
    requestedPropertyId?: string;
  }): Promise<{ id: number; message: string }> {
    const res = await fetch(`${API_BASE}/auth/admin-signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  async getMe(): Promise<{ user: User; tenantDetails: any; properties: Property[] }> {
    const res = await fetch(`${API_BASE}/auth/me`, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  // Properties
  async getProperties(): Promise<Property[]> {
    const res = await fetch(`${API_BASE}/properties`, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async createProperty(data: {
    name: string;
    address?: string;
    city?: string;
    phone?: string;
    email?: string;
    upi_id?: string;
    bank_account_name?: string;
    bank_account_number?: string;
    bank_ifsc?: string;
    adminId?: number | null;
  }): Promise<{ id: number; message: string }> {
    const res = await fetch(`${API_BASE}/properties`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  async updateProperty(
    propertyId: number,
    data: {
      name: string;
      address?: string;
      city?: string;
      phone?: string;
      email?: string;
      upi_id?: string;
      bank_account_name?: string;
      bank_account_number?: string;
      bank_ifsc?: string;
      adminId?: number | null;
    }
  ): Promise<{ message: string }> {
    const res = await fetch(`${API_BASE}/properties/${propertyId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  async archiveProperty(propertyId: number): Promise<{ message: string }> {
    const res = await fetch(`${API_BASE}/properties/${propertyId}/archive`, {
      method: 'POST',
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async restoreProperty(propertyId: number): Promise<{ message: string }> {
    const res = await fetch(`${API_BASE}/properties/${propertyId}/restore`, {
      method: 'POST',
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async getPropertySharingRents(propertyId: number): Promise<SharingRentItem[]> {
    const res = await fetch(`${API_BASE}/superadmin/properties/${propertyId}/sharing-rents`, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async updatePropertySharingRents(
    propertyId: number,
    rates: Array<{ capacity: number; rentPerBed: number }>
  ): Promise<{ sharing_rents: SharingRentItem[]; message: string }> {
    const res = await fetch(`${API_BASE}/superadmin/properties/${propertyId}/sharing-rents`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify({ rates }),
    });
    return handleResponse(res);
  },

  // Rooms & Beds
  async getRooms(propertyId: number): Promise<Room[]> {
    const res = await fetch(`${API_BASE}/properties/${propertyId}/rooms`, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async createRoom(propertyId: number, data: { roomNumber: string; floor: number; capacity: number; rentPerBed: number; roomType: string; hasBathroom: boolean }): Promise<{ id: number }> {
    const res = await fetch(`${API_BASE}/properties/${propertyId}/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  async deleteRoom(roomId: number): Promise<{ message: string }> {
    const res = await fetch(`${API_BASE}/rooms/${roomId}`, {
      method: 'DELETE',
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  // Tenants
  async getTenants(propertyId: number, status: string = 'all', query?: string): Promise<Tenant[]> {
    let url = `${API_BASE}/properties/${propertyId}/tenants?status=${status}`;
    if (query) url += `&q=${encodeURIComponent(query)}`;
    const res = await fetch(url, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async addTenant(propertyId: number, data: Partial<Tenant> & { roomId: number; bedId: number; joinedDate: string; createPortalAccount?: boolean }): Promise<{ id: number; temporaryPassword?: string }> {
    const res = await fetch(`${API_BASE}/properties/${propertyId}/tenants`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  async updateTenant(tenantId: number, data: Partial<Tenant>): Promise<{ message: string }> {
    const res = await fetch(`${API_BASE}/tenants/${tenantId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  async checkoutTenant(tenantId: number, checkoutDate?: string): Promise<{ message: string }> {
    const res = await fetch(`${API_BASE}/tenants/${tenantId}/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify({ checkoutDate }),
    });
    return handleResponse(res);
  },

  async restoreTenant(tenantId: number): Promise<{ message: string }> {
    const res = await fetch(`${API_BASE}/tenants/${tenantId}/restore`, {
      method: 'POST',
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  // Payments
  async getPayments(propertyId: number, period?: string): Promise<Payment[]> {
    let url = `${API_BASE}/properties/${propertyId}/payments`;
    if (period) url += `?period=${encodeURIComponent(period)}`;
    const res = await fetch(url, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async getReceipt(paymentId: number): Promise<Payment> {
    const res = await fetch(`${API_BASE}/payments/${paymentId}/receipt`, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  // Reminders
  async getReminders(propertyId: number, period?: string): Promise<ReminderTenant[]> {
    let url = `${API_BASE}/properties/${propertyId}/reminders`;
    if (period) url += `?period=${encodeURIComponent(period)}`;
    const res = await fetch(url, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  // Expenses
  async getExpenses(propertyId: number, period?: string): Promise<Expense[]> {
    let url = `${API_BASE}/properties/${propertyId}/expenses`;
    if (period) url += `?period=${encodeURIComponent(period)}`;
    const res = await fetch(url, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async addExpense(propertyId: number, data: { category: string; amount: number; date: string; note: string }): Promise<{ id: number }> {
    const res = await fetch(`${API_BASE}/properties/${propertyId}/expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  async deleteExpense(id: number): Promise<{ message: string }> {
    const res = await fetch(`${API_BASE}/expenses/${id}`, {
      method: 'DELETE',
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  // Financial Reports
  async getSummary(propertyId: number, period?: string): Promise<FinancialSummary> {
    let url = `${API_BASE}/properties/${propertyId}/reports/summary`;
    if (period) url += `?period=${encodeURIComponent(period)}`;
    const res = await fetch(url, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  // Complaints
  async getComplaints(propertyId: number): Promise<Complaint[]> {
    const res = await fetch(`${API_BASE}/properties/${propertyId}/complaints`, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async updateComplaintStatus(complaintId: number, status: string, resolutionNote?: string): Promise<{ message: string }> {
    const res = await fetch(`${API_BASE}/complaints/${complaintId}/status`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify({ status, resolutionNote }),
    });
    return handleResponse(res);
  },

  // Notices
  async getNotices(propertyId: number): Promise<Notice[]> {
    const res = await fetch(`${API_BASE}/properties/${propertyId}/notices`, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async addNotice(propertyId: number, data: { title: string; message: string; priority: string }): Promise<{ id: number }> {
    const res = await fetch(`${API_BASE}/properties/${propertyId}/notices`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  async deleteNotice(noticeId: number): Promise<void> {
    const res = await fetch(`${API_BASE}/notices/${noticeId}`, {
      method: 'DELETE',
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  // Tenant Portal
  async getTenantMe(): Promise<any> {
    const res = await fetch(`${API_BASE}/tenant/me`, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async getTenantRoommates(): Promise<{ id: number; name: string; bedNumber: string; phone: string | null }[]> {
    const res = await fetch(`${API_BASE}/tenant/roommates`, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async submitTenantPayment(data: {
    amount: number;
    ref: string;
    method?: Payment['method'];
    period?: string;
  }): Promise<{ id: number; status: string; message: string }> {
    const res = await fetch(`${API_BASE}/tenant/payments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  async reviewPayment(
    paymentId: number,
    decision: 'approve' | 'reject',
    note?: string
  ): Promise<{ status: string; receipt_no?: string; message: string }> {
    const res = await fetch(`${API_BASE}/payments/${paymentId}/review`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify({ decision, note }),
    });
    return handleResponse(res);
  },

  async changePassword(
    currentPassword: string,
    newPassword: string
  ): Promise<{ token: string; refreshToken: string; expiresIn: number; message: string }> {
    const res = await fetch(`${API_BASE}/auth/change-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    const data = await handleResponse<{ token: string; refreshToken: string; expiresIn: number; message: string }>(res);
    storeTokens(data);
    return data;
  },

  async resetTenantPassword(tenantId: number): Promise<{ temporaryPassword: string; message: string }> {
    const res = await fetch(`${API_BASE}/tenants/${tenantId}/reset-password`, {
      method: 'POST',
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async getTenantPayments(): Promise<Payment[]> {
    const res = await fetch(`${API_BASE}/tenant/payments`, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async submitTenantComplaint(data: { title: string; description: string; category?: string; priority?: string }): Promise<{ id: number }> {
    const res = await fetch(`${API_BASE}/tenant/complaints`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  async getTenantComplaints(): Promise<Complaint[]> {
    const res = await fetch(`${API_BASE}/tenant/complaints`, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async submitTenantStayRequest(data: {
    request_type: string;
    title: string;
    description: string;
    target_date?: string;
  }): Promise<{ id: number; message: string }> {
    const res = await fetch(`${API_BASE}/tenant/requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  async getTenantStayRequests(): Promise<StayRequest[]> {
    const res = await fetch(`${API_BASE}/tenant/requests`, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  // Super Admin: Admin Governance & Signup Approval Queue
  async getSuperAdminAdmins(): Promise<AdminAccount[]> {
    const res = await fetch(`${API_BASE}/superadmin/admins`, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async createAdminAccount(data: {
    name: string;
    email: string;
    phone?: string;
    password: string;
    propertyId?: number | null;
    permissions?: AdminPermissions;
  }): Promise<{ id: number; message: string }> {
    const res = await fetch(`${API_BASE}/superadmin/admins`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  async updateAdminAccount(
    adminId: number,
    data: {
      name?: string;
      phone?: string;
      propertyId?: number | null;
      permissions?: AdminPermissions;
    }
  ): Promise<{ message: string }> {
    const res = await fetch(`${API_BASE}/superadmin/admins/${adminId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  async toggleAdminStatus(adminId: number, isActive: boolean): Promise<{ message: string }> {
    const res = await fetch(`${API_BASE}/superadmin/admins/${adminId}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify({ isActive }),
    });
    return handleResponse(res);
  },

  async resetAdminAccess(adminId: number, password?: string): Promise<{ message: string }> {
    const res = await fetch(`${API_BASE}/superadmin/admins/${adminId}/reset-access`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(password ? { password } : {}),
    });
    return handleResponse(res);
  },

  async deleteAdminAccount(adminId: number): Promise<{ message: string }> {
    const res = await fetch(`${API_BASE}/superadmin/admins/${adminId}`, {
      method: 'DELETE',
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async getAdminSignupRequests(): Promise<AdminSignupRequest[]> {
    const res = await fetch(`${API_BASE}/superadmin/admin-requests`, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async approveAdminSignupRequest(
    requestId: number,
    data: { propertyId?: number | null; permissions?: AdminPermissions }
  ): Promise<{ id: number; message: string }> {
    const res = await fetch(`${API_BASE}/superadmin/admin-requests/${requestId}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  async rejectAdminSignupRequest(requestId: number, note?: string): Promise<{ message: string }> {
    const res = await fetch(`${API_BASE}/superadmin/admin-requests/${requestId}/reject`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(note ? { note } : {}),
    });
    return handleResponse(res);
  },

  // Backup Export
  getBackupExportUrl(propertyId?: number): string {
    return `${API_BASE}/backup/export${propertyId ? `?propertyId=${propertyId}` : ''}`;
  },

  async downloadBackupExport(propertyId?: number): Promise<Blob> {
    const url = this.getBackupExportUrl(propertyId);
    const res = await fetch(url, { headers: getAuthHeader() });
    if (!res.ok) {
      let msg = 'Failed to export backup';
      try {
        const data = await res.json();
        msg = data.error || data.message || msg;
      } catch {}
      throw new Error(msg);
    }
    return res.blob();
  },

  async saveBackupExcel(propertyId?: number): Promise<void> {
    const blob = await this.downloadBackupExport(propertyId);
    const headerBytes = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
    const isValidXlsxZip = headerBytes[0] === 0x50 && headerBytes[1] === 0x4b; // 'PK' OOXML signature
    if (!isValidXlsxZip) {
      throw new Error(
        'Backend returned non-Excel data (likely an un-restarted server still returning JSON). Restart the backend server and try again.'
      );
    }
    const blobUrl = URL.createObjectURL(
      new Blob([blob], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      })
    );
    const a = document.createElement('a');
    a.href = blobUrl;
    const tag = propertyId ? `property-${propertyId}` : 'all-properties';
    a.download = `staydesk-backup-${tag}-${new Date().toISOString().slice(0, 10)}.xlsx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
  },
};
