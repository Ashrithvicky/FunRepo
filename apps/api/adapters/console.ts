import { randomUUID } from 'node:crypto';
import { log } from '../http/logger.ts';
import type { EmailMessage, EmailSender } from './email.ts';
import type { SmsMessage, SmsSender } from './sms.ts';
import type { PushMessage, PushSender } from './push.ts';

// Local senders keep sent messages in memory (for tests) and log metadata only, never content.
class RecordingSender<T> {
  readonly sent: Array<T & { id: string }> = [];
  private readonly channel: string;

  constructor(channel: string) {
    this.channel = channel;
  }

  async send(message: T): Promise<{ id: string }> {
    const id = randomUUID();
    this.sent.push({ ...message, id });
    log('info', `${this.channel}_sent`, { provider: 'console', messageId: id });
    return { id };
  }
}

export class ConsoleEmailSender extends RecordingSender<EmailMessage> implements EmailSender {
  constructor() {
    super('email');
  }
}

export class ConsoleSmsSender extends RecordingSender<SmsMessage> implements SmsSender {
  constructor() {
    super('sms');
  }
}

export class ConsolePushSender extends RecordingSender<PushMessage> implements PushSender {
  constructor() {
    super('push');
  }
}
