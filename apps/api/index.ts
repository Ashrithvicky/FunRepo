import { db, initDb } from './db.ts';
import { seedData } from './seed.ts';
import { config } from './config.ts';
import { createApp } from './app.ts';

const PORT = config.PORT;

// Initialize the schema, but only seed demo data when explicitly enabled.
initDb();
if (config.SEED_DEMO_DATA) seedData();

const app = createApp();
const server = app.listen(Number(PORT), '0.0.0.0', () => {
  console.log(`StayDesk Production API Server running on port ${PORT}`);
});

let shuttingDown = false;
function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`${signal} received, shutting down`);

  const forceExit = setTimeout(() => {
    console.error('Graceful shutdown timed out; forcing exit');
    process.exit(1);
  }, 10_000);
  forceExit.unref();

  server.close(() => {
    try {
      db.close();
    } catch (error) {
      console.error('Failed to close database:', error);
    }
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
