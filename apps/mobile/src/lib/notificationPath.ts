/** Paths in notification data must be in-app routes; anything else is ignored. */
export function safeNotificationPath(data: unknown): string | null {
  const path = typeof data === 'object' && data !== null ? (data as { path?: unknown }).path : undefined;
  return typeof path === 'string' && /^\/[A-Za-z0-9/_-]*$/.test(path) ? path : null;
}
