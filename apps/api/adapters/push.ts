export interface PushMessage {
  userId: number;
  title: string;
  body: string;
  data?: Record<string, string>;
}

export interface PushSender {
  send(message: PushMessage): Promise<{ id: string }>;
}
