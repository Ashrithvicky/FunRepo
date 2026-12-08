import { createHmac, timingSafeEqual } from 'node:crypto';

export const DEFAULT_PAGE_LIMIT = 50;
export const MAX_PAGE_LIMIT = 200;

export type CursorPosition = Array<string | number>;

export interface PageRequest {
  limit: number;
  // Keyset position of the last row of the previous page: [id] or [updated_at, id].
  after?: CursorPosition;
  // Normalised ISO timestamp; rows are then ordered by updated_at, id.
  updatedSince?: string;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
  hasMore: boolean;
}

export type ParsedPageQuery =
  | { paginated: false }
  | { paginated: true; limit: number; cursor?: string; updatedSince?: string }
  | { error: string };

export type ResolvedPage = { paginated: false } | { paginated: true; request: PageRequest } | { error: string };

const isoPattern = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?$/;

export function normalizeIsoTimestamp(value: string): string | null {
  if (!isoPattern.test(value)) return null;
  let text = value;
  if (!text.includes('T')) text = `${text}T00:00:00Z`;
  else if (!/(Z|[+-]\d{2}:\d{2})$/.test(text)) text = `${text}Z`;
  const date = new Date(text);
  const [year, month, day] = value.slice(0, 10).split('-').map(Number);
  const calendar = new Date(Date.UTC(year, month - 1, day));
  if (calendar.getUTCMonth() !== month - 1 || calendar.getUTCDate() !== day) return null;
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function parseLimit(raw: unknown, fallback = DEFAULT_PAGE_LIMIT): number | null {
  if (raw === undefined) return fallback;
  if (typeof raw !== 'string' || !/^\d{1,6}$/.test(raw)) return null;
  const limit = Number(raw);
  return limit >= 1 && limit <= MAX_PAGE_LIMIT ? limit : null;
}

export function parsePageQuery(query: Record<string, unknown>): ParsedPageQuery {
  const hasLimit = query.limit !== undefined;
  const hasCursor = query.cursor !== undefined;
  const hasSince = query.updated_since !== undefined;
  if (!hasLimit && !hasCursor && !hasSince) return { paginated: false };

  const limit = parseLimit(query.limit);
  if (limit === null) return { error: `limit must be an integer between 1 and ${MAX_PAGE_LIMIT}` };

  let updatedSince: string | undefined;
  if (hasSince) {
    const normalized = typeof query.updated_since === 'string' ? normalizeIsoTimestamp(query.updated_since) : null;
    if (!normalized) return { error: 'updated_since must be an ISO-8601 timestamp' };
    updatedSince = normalized;
  }

  let cursor: string | undefined;
  if (hasCursor) {
    if (typeof query.cursor !== 'string' || query.cursor === '') return { error: 'Invalid cursor' };
    cursor = query.cursor;
  }
  return { paginated: true, limit, cursor, updatedSince };
}

function sign(secret: string, payload: string): Buffer {
  return createHmac('sha256', secret).update(payload).digest();
}

export function encodeCursor(secret: string, scope: string, position: CursorPosition): string {
  const payload = Buffer.from(JSON.stringify({ s: scope, p: position })).toString('base64url');
  return `${payload}.${sign(secret, payload).toString('base64url')}`;
}

// Returns null for tampered, malformed or foreign (different scope) cursors.
export function decodeCursor(secret: string, token: string, scope: string): CursorPosition | null {
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const [payload, signature] = parts;
  const given = Buffer.from(signature, 'base64url');
  const expected = sign(secret, payload);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const decoded: unknown = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (typeof decoded !== 'object' || decoded === null) return null;
    const { s, p } = decoded as { s?: unknown; p?: unknown };
    if (s !== scope || !Array.isArray(p)) return null;
    if (!p.every((part) => typeof part === 'string' || (typeof part === 'number' && Number.isFinite(part)))) return null;
    return p;
  } catch {
    return null;
  }
}

function positionMatches(position: CursorPosition, updatedMode: boolean): boolean {
  return updatedMode
    ? position.length === 2 && typeof position[0] === 'string' && typeof position[1] === 'number'
    : position.length === 1 && typeof position[0] === 'number';
}

/** Parses limit/cursor/updated_since and verifies the cursor belongs to `scope` (list + property + filters). */
export function resolvePageRequest(query: Record<string, unknown>, secret: string, scope: string[]): ResolvedPage {
  const parsed = parsePageQuery(query);
  if (!('paginated' in parsed)) return parsed;
  if (!parsed.paginated) return parsed;

  const fullScope = JSON.stringify([...scope, parsed.updatedSince ?? null]);
  const request: PageRequest = { limit: parsed.limit, updatedSince: parsed.updatedSince };
  if (parsed.cursor !== undefined) {
    const position = decodeCursor(secret, parsed.cursor, fullScope);
    if (!position || !positionMatches(position, parsed.updatedSince !== undefined)) return { error: 'Invalid cursor' };
    request.after = position;
  }
  return { paginated: true, request };
}

export function buildPage<T extends { id: number; updated_at?: unknown }>(
  rows: T[],
  request: PageRequest,
  secret: string,
  scope: string[],
): Page<T> {
  const hasMore = rows.length > request.limit;
  const items = hasMore ? rows.slice(0, request.limit) : rows;
  const last = items[items.length - 1];
  let nextCursor: string | null = null;
  if (hasMore && last) {
    const position = request.updatedSince !== undefined ? [String(last.updated_at ?? ''), last.id] : [last.id];
    nextCursor = encodeCursor(secret, JSON.stringify([...scope, request.updatedSince ?? null]), position);
  }
  return { items, nextCursor, hasMore };
}

export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}
