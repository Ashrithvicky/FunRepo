import { describe, expect, it, vi } from 'vitest';
import { createApiClient, type ApiTransport, type RequestOptions } from '@staydesk/api-client';
import { profileUpdateSchema } from '@staydesk/shared/schemas';

describe('shared API client', () => {
  it('exposes shared validation through the package boundary', () => {
    expect(profileUpdateSchema.parse({ name: '  Resident  ', phone: '  123  ' })).toEqual({
      name: 'Resident',
      phone: '123',
    });
    expect(profileUpdateSchema.safeParse({ name: '', phone: '123' }).success).toBe(false);
  });

  it('passes authentication and stay-review requests through the injected transport', async () => {
    const calls: { path: string; options?: RequestOptions }[] = [];
    const session = { token: 'access', refreshToken: 'refresh', expiresIn: 900, user: { id: 1 } };
    const storeSession = vi.fn(async () => {});
    const transport: ApiTransport = {
      request: async <T>(path: string, options?: RequestOptions): Promise<T> => {
        calls.push({ path, options });
        return (path === '/auth/sign-in' ? session : { message: 'ok' }) as T;
      },
      download: async () => new Response(),
      getRefreshToken: () => 'refresh',
      storeSession,
      clearStoredSession: async () => {},
    };
    const client = createApiClient(transport);
    await client.authApi.signIn('person@example.invalid', 'password');
    await client.communicationsApi.reviewStayRequest(7, 'reject', 'Not available');
    await client.authApi.requestDeletion('Please review');
    await client.superAdminApi.reviewDeletionRequest(8, 'approve', 'Reviewed');

    expect(storeSession).toHaveBeenCalledWith(session);
    expect(calls).toEqual([
      { path: '/auth/sign-in', options: { method: 'POST', auth: false, body: { email: 'person@example.invalid', password: 'password' } } },
      { path: '/stay-requests/7/review', options: { method: 'PUT', body: { decision: 'reject', remark: 'Not available' }, idempotencyKey: undefined } },
      { path: '/auth/deletion-requests', options: { method: 'POST', body: { reason: 'Please review' }, idempotencyKey: undefined } },
      { path: '/superadmin/deletion-requests/8/review', options: { method: 'PUT', body: { decision: 'approve', note: 'Reviewed' }, idempotencyKey: undefined } },
    ]);
  });
});
