import type { Request, Response, Router } from 'express';
import { nowIso } from '../clock.ts';
import { db } from '../db.ts';
import { isDatabaseReady } from '../queries.ts';

export function registerHealthRoutes(api: Router): void {
  api.get('/health', (req: Request, res: Response) => {
    res.json({ status: 'ok', name: 'StayDesk API', time: nowIso() });
  });

  api.get('/health/ready', (_req: Request, res: Response) => {
    if (isDatabaseReady(db)) {
      res.json({ status: 'ready' });
    } else {
      res.status(503).json({ status: 'unavailable' });
    }
  });
}
