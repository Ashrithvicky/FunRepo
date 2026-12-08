import express, { type Request, type Response } from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import { config } from './config.ts';
import { registerAllRoutes } from './routes/index.ts';
import { errorHandler, notFoundHandler, registerIdParamValidation } from './http/middleware.ts';
import { isApiPath } from './http/errors.ts';
import { apiVersionHeader, requestContext } from './http/requestContext.ts';

export function createApp() {
  const app = express();

  app.set('trust proxy', config.TRUST_PROXY ? 1 : false);
  app.use(requestContext);
  app.use(cors({ origin: config.CORS_ORIGINS }));
  app.use(express.json({ limit: '100kb' }));

  const api = express.Router();
  registerIdParamValidation(api);
  registerAllRoutes(api);
  app.use('/api/v1', apiVersionHeader('1'), api);
  // Legacy alias: identical behaviour, kept for existing clients.
  app.use('/api', api);

  const distDir = path.resolve(process.cwd(), 'dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response, next) => {
      if (isApiPath(req.path)) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
