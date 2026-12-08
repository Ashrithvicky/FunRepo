import { log } from '../http/logger.ts';
import type { PushMessage, PushSender } from './push.ts';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

// Sends through Expo's push service to every device token registered for the user.
export class ExpoPushSender implements PushSender {
  private readonly lookupTokens: (userId: number) => string[];

  constructor(lookupTokens: (userId: number) => string[]) {
    this.lookupTokens = lookupTokens;
  }

  async send(message: PushMessage): Promise<{ id: string }> {
    const tokens = this.lookupTokens(message.userId);
    if (tokens.length === 0) return { id: 'no-device' };
    const response = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(tokens.map((to) => ({ to, title: message.title, body: message.body, data: message.data ?? {}, sound: 'default' }))),
    });
    if (!response.ok) {
      log('error', 'push_failed', { status: response.status });
      throw new Error(`Push service responded with ${response.status}`);
    }
    return { id: `expo-${tokens.length}` };
  }
}
