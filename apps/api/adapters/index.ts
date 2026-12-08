import path from 'node:path';
import type { EmailSender } from './email.ts';
import type { SmsSender } from './sms.ts';
import type { PushSender } from './push.ts';
import { LocalDiskStorage, type FileStorage } from './storage.ts';
import { SmtpEmailSender } from './smtp.ts';
import { ExpoPushSender } from './expoPush.ts';
import { ConsoleEmailSender, ConsolePushSender, ConsoleSmsSender } from './console.ts';

export interface AdapterConfig {
  JWT_SECRET: string;
  EMAIL_PROVIDER: 'console' | 'smtp';
  SMTP_URL?: string;
  EMAIL_FROM?: string;
  SMS_PROVIDER: 'console';
  PUSH_PROVIDER: 'console' | 'expo';
  pushTokenLookup?: (userId: number) => string[];
  STORAGE_PROVIDER: 'local';
  UPLOADS_DIR?: string;
}

export interface Adapters {
  email: EmailSender;
  sms: SmsSender;
  push: PushSender;
  storage: FileStorage;
}

// Provider values are validated in config.ts; a vendor implementation would be selected here.
export function createAdapters(settings: AdapterConfig): Adapters {
  return {
    email: settings.EMAIL_PROVIDER === 'smtp' && settings.SMTP_URL && settings.EMAIL_FROM
      ? new SmtpEmailSender(settings.SMTP_URL, settings.EMAIL_FROM)
      : new ConsoleEmailSender(),
    sms: new ConsoleSmsSender(),
    push: settings.PUSH_PROVIDER === 'expo' && settings.pushTokenLookup
      ? new ExpoPushSender(settings.pushTokenLookup)
      : new ConsolePushSender(),
    storage: new LocalDiskStorage({
      root: settings.UPLOADS_DIR ?? path.resolve(process.cwd(), 'backend/data/uploads'),
      secret: settings.JWT_SECRET,
    }),
  };
}
