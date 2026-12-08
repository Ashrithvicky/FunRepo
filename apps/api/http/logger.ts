import { nowIso } from '../clock.ts';

type Level = 'debug' | 'info' | 'warn' | 'error';

const order: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

function threshold(): number {
  if (process.env.NODE_ENV === 'test') return Infinity;
  const configured = process.env.LOG_LEVEL as Level | undefined;
  return configured && configured in order ? order[configured] : order.info;
}

// One JSON line per event. Callers must never pass bodies, tokens or credentials.
export function log(level: Level, msg: string, fields: Record<string, unknown> = {}): void {
  if (order[level] < threshold()) return;
  const line = JSON.stringify({ ts: nowIso(), level, msg, ...fields });
  if (level === 'error') console.error(line);
  else console.log(line);
}
