import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadEnvFile } from 'node:process';
import { z } from 'zod';

const envFile = resolve(process.cwd(), '.env');
if (existsSync(envFile)) loadEnvFile(envFile);

const environmentSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  JWT_SECRET: z.string().min(32),
  DB_PATH: z.string().min(1).default('backend/data/staydesk.db'),
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:5173')
    .transform((value) => value.split(',').map((origin) => origin.trim()).filter(Boolean))
    .refine((origins) => origins.length > 0),
  SEED_DEMO_DATA: z.enum(['true', 'false']).default('false').transform((value) => value === 'true'),
  AUTH_MAX_FAILED_ATTEMPTS: z.coerce.number().int().min(1).max(1000).default(10),
  AUTH_LOCKOUT_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
  ACCESS_TOKEN_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
  REFRESH_TOKEN_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  TRUST_PROXY: z.enum(['true', 'false']).default('false').transform((value) => value === 'true'),
  EMAIL_PROVIDER: z.enum(['console', 'smtp'], { error: 'EMAIL_PROVIDER must be "console" or "smtp"' }).default('console'),
  SMTP_URL: z.string().min(1).optional(),
  EMAIL_FROM: z.string().min(3).optional(),
  APP_PUBLIC_URL: z.string().url().optional(),
  SMS_PROVIDER: z.enum(['console'], { error: 'SMS_PROVIDER must be "console"' }).default('console'),
  PUSH_PROVIDER: z.enum(['console', 'expo'], { error: 'PUSH_PROVIDER must be "console" or "expo"' }).default('console'),
  STORAGE_PROVIDER: z.enum(['local'], { error: 'STORAGE_PROVIDER must be "local"' }).default('local'),
});

const result = environmentSchema.safeParse(process.env);
if (!result.success) {
  const invalidVariables = result.error.issues
    .map((issue) => `${issue.path.join('.')}${issue.path[0] && /_PROVIDER$/.test(String(issue.path[0])) ? ` (${issue.message})` : ''}`)
    .join(', ');
  throw new Error(`Invalid server configuration. Check these environment variables: ${invalidVariables}`);
}

if (result.data.EMAIL_PROVIDER === 'smtp' && (!result.data.SMTP_URL || !result.data.EMAIL_FROM)) {
  throw new Error('EMAIL_PROVIDER=smtp requires SMTP_URL and EMAIL_FROM.');
}

if (
  result.data.NODE_ENV === 'production' &&
  /change.?me|replace|example|placeholder/i.test(result.data.JWT_SECRET)
) {
  throw new Error('JWT_SECRET must be replaced with a unique random value in production.');
}

if (result.data.NODE_ENV === 'production' && result.data.SEED_DEMO_DATA) {
  throw new Error('SEED_DEMO_DATA must not be enabled in production.');
}

export const config = Object.freeze({
  ...result.data,
  DB_PATH: resolve(process.cwd(), result.data.DB_PATH),
});
