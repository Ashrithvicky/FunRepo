import { createHash } from 'node:crypto';
import type { NextFunction, Response } from 'express';
import type { AuthRequest } from '../auth.ts';
import { nowIso } from '../clock.ts';
import { db } from '../db.ts';
import { findIdempotencyKey, saveIdempotencyKey } from '../idempotency.ts';

const keyPattern = /^[A-Za-z0-9._:-]{8,128}$/;

function hashBody(body: unknown): string {
  return createHash('sha256').update(JSON.stringify(body ?? null)).digest('hex');
}

// Must run after authenticateToken: keys are scoped per user.
export function idempotency(req: AuthRequest, res: Response, next: NextFunction): void {
  const header = req.headers['idempotency-key'];
  if (header === undefined) {
    next();
    return;
  }
  if (typeof header !== 'string' || !keyPattern.test(header)) {
    res.status(400).json({
      error: 'Idempotency-Key must be 8-128 characters of letters, digits, . _ : -',
      code: 'invalid_idempotency_key',
    });
    return;
  }
  if (!req.user) {
    next();
    return;
  }

  const userId = req.user.id;
  const method = req.method;
  const path = req.path;
  const requestHash = hashBody(req.body);
  const existing = findIdempotencyKey(db, userId, header, nowIso());

  if (existing) {
    if (existing.method !== method || existing.path !== path || existing.request_hash !== requestHash) {
      res.status(422).json({
        error: 'Idempotency-Key was already used with a different request',
        code: 'idempotency_key_reused',
      });
      return;
    }
    res.setHeader('Idempotent-Replay', 'true');
    res.status(existing.status_code).json(JSON.parse(existing.response_body));
    return;
  }

  const send = res.json.bind(res);
  res.json = ((body?: unknown) => {
    if (res.statusCode < 300) {
      try {
        saveIdempotencyKey(
          db,
          { userId, key: header, method, path, requestHash, statusCode: res.statusCode, responseBody: JSON.stringify(body ?? null) },
          nowIso(),
        );
      } catch (error) {
        console.error(JSON.stringify({ level: 'error', msg: 'idempotency_store_failed', requestId: req.requestId, error: (error as Error).message }));
      }
    }
    return send(body);
  }) as Response['json'];
  next();
}
