const BASE = import.meta.env.VITE_API_URL ?? '/api/v1';

export interface Overview {
  totals: { properties: number; archivedProperties: number; admins: number; activeTenants: number; pendingAppDeletionRequests: number };
  properties: Array<{ id: number; name: string; city: string | null; status: string; total_beds: number; occupied_beds: number; active_tenants: number }>;
}

export interface AppDeletionRequest {
  id: number;
  user_name: string | null;
  user_email: string | null;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  review_note: string | null;
  created_at: string;
}

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

// The operator token lives only in memory, so a page reload signs the operator out.
let token: string | null = null;

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(typeof data.error === 'string' ? data.error : 'Request failed', response.status);
  return data as T;
}

export const api = {
  async signIn(email: string, password: string) {
    const result = await request<{ token: string; operator: { name: string; email: string } }>('POST', '/operator/sign-in', { email, password });
    token = result.token;
    return result.operator;
  },
  signOut() {
    token = null;
  },
  overview: () => request<Overview>('GET', '/operator/overview'),
  deletionRequests: () => request<AppDeletionRequest[]>('GET', '/operator/app-deletion-requests'),
  review: (id: number, decision: 'approve' | 'reject', note: string) =>
    request<{ message: string }>('PUT', `/operator/app-deletion-requests/${id}/review`, { decision, note }),
};
