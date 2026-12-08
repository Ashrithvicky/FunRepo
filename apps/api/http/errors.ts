import type { NextFunction, Request, Response } from 'express';
import { ENVELOPE_EXEMPT } from './requestContext.ts';

// The 404 and malformed-JSON bodies are a published contract ({ error } only);
// their request id is carried by the X-Request-Id header instead.
function keepBodyShape(res: Response) {
  if (res.locals) res.locals[ENVELOPE_EXEMPT] = true;
}

export const isApiPath = (path: string) => path === '/api' || path.startsWith('/api/');

export function notFoundHandler(req: Request, res: Response, next: NextFunction) {
  if (isApiPath(req.path)) {
    keepBodyShape(res);
    res.status(404).json({ error: 'API endpoint not found' });
    return;
  }
  next();
}

export function errorHandler(err: any, req: Request, res: Response, next: NextFunction) {
  if (res.headersSent) {
    next(err);
    return;
  }
  if (err?.type === 'entity.parse.failed') {
    keepBodyShape(res);
    res.status(400).json({ error: 'Request body must be valid JSON' });
    return;
  }
  const requestId = req.requestId;
  const withContext = (code: string) => (requestId ? { code, requestId } : {});
  if (err?.type === 'entity.too.large') {
    res.status(413).json({ error: 'Request body is too large', ...withContext('payload_too_large') });
    return;
  }
  console.error(JSON.stringify({ level: 'error', msg: 'unhandled_error', requestId, error: err?.message ?? String(err), stack: err?.stack }));
  res.status(500).json({ error: 'Internal server error', ...withContext('internal_error') });
}
