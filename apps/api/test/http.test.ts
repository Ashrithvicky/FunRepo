import { describe, expect, it, vi } from 'vitest';
import { nonNegativeNumberSchema } from '../http/schemas.ts';
import { errorHandler, notFoundHandler } from '../http/errors.ts';

describe('nonNegativeNumberSchema', () => {
  it('accepts plain amounts and rejects hex, exponent, negative and over-precise values', () => {
    expect(nonNegativeNumberSchema.parse('6500.50')).toBe(6500.5);
    expect(nonNegativeNumberSchema.parse(0)).toBe(0);
    for (const bad of ['0x10', '1e3', '-5', '12.345', '', ' ', 12.345, -1, 1e12]) {
      expect(nonNegativeNumberSchema.safeParse(bad).success, String(bad)).toBe(false);
    }
  });
});

function mockRes(headersSent = false) {
  const res: any = { headersSent };
  res.status = vi.fn(() => res);
  res.json = vi.fn(() => res);
  return res;
}

describe('notFoundHandler', () => {
  it('returns JSON 404 for unmatched API paths', () => {
    const res = mockRes();
    const next = vi.fn();
    for (const path of ['/api', '/api/nope']) {
      notFoundHandler({ path } as any, res, next);
      expect(res.status).toHaveBeenLastCalledWith(404);
      expect(res.json).toHaveBeenLastCalledWith({ error: 'API endpoint not found' });
    }
    expect(next).not.toHaveBeenCalled();
  });

  it('passes non-API paths through', () => {
    const res = mockRes();
    const next = vi.fn();
    notFoundHandler({ path: '/apian' } as any, res, next);
    expect(next).toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
  });
});

describe('errorHandler', () => {
  it('maps malformed JSON to 400 and oversized bodies to 413', () => {
    const bad = mockRes();
    errorHandler({ type: 'entity.parse.failed' }, {} as any, bad, vi.fn());
    expect(bad.status).toHaveBeenCalledWith(400);
    expect(bad.json).toHaveBeenCalledWith({ error: 'Request body must be valid JSON' });

    const big = mockRes();
    errorHandler({ type: 'entity.too.large' }, {} as any, big, vi.fn());
    expect(big.status).toHaveBeenCalledWith(413);
    expect(big.json).toHaveBeenCalledWith({ error: 'Request body is too large' });
  });

  it('hides internals on unexpected errors', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = mockRes();
    errorHandler(new Error('secret detail'), {} as any, res, vi.fn());
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({ error: 'Internal server error' });
    spy.mockRestore();
  });

  it('delegates when headers were already sent', () => {
    const res = mockRes(true);
    const next = vi.fn();
    const err = new Error('late');
    errorHandler(err, {} as any, res, next);
    expect(next).toHaveBeenCalledWith(err);
    expect(res.status).not.toHaveBeenCalled();
  });
});
