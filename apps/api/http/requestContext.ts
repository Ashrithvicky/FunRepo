import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { log } from './logger.ts';

const requestIdPattern = /^[A-Za-z0-9._-]{1,64}$/;

export function resolveRequestId(inbound: unknown): string {
  return typeof inbound === 'string' && requestIdPattern.test(inbound) ? inbound : randomUUID();
}

// Error responses from the shared error handlers set this to keep their documented body shape.
export const ENVELOPE_EXEMPT = 'envelopeExempt';

export function requestContext(req: Request, res: Response, next: NextFunction): void {
  const requestId = resolveRequestId(req.headers['x-request-id']);
  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);
  const startedAt = process.hrtime.bigint();

  const originalJson = res.json.bind(res);
  res.json = ((body?: unknown) => {
    if (
      res.statusCode >= 400 &&
      !res.locals[ENVELOPE_EXEMPT] &&
      body !== null &&
      typeof body === 'object' &&
      !Array.isArray(body) &&
      typeof (body as Record<string, unknown>).error === 'string' &&
      !('requestId' in body)
    ) {
      return originalJson({ ...(body as object), requestId });
    }
    return originalJson(body);
  }) as Response['json'];

  res.on('finish', () => {
    const path = req.originalUrl.split('?')[0];
    const isHealth = /^\/api(\/v1)?\/health/.test(path);
    if (isHealth && res.statusCode < 400) return;
    const userId = (req as Request & { user?: { id?: number } }).user?.id;
    const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
    log(level, 'request', {
      requestId,
      method: req.method,
      path,
      status: res.statusCode,
      durationMs: Math.round(Number(process.hrtime.bigint() - startedAt) / 1e4) / 100,
      ...(userId !== undefined ? { userId } : {}),
    });
  });
  next();
}

export function apiVersionHeader(version: string) {
  return (_req: Request, res: Response, next: NextFunction): void => {
    res.setHeader('X-API-Version', version);
    next();
  };
}
