import nodemailer from 'nodemailer';
import type { EmailMessage, EmailSender } from './email.ts';

export class SmtpEmailSender implements EmailSender {
  private readonly transport: nodemailer.Transporter;
  private readonly from: string;

  constructor(smtpUrl: string, from: string) {
    this.transport = nodemailer.createTransport(smtpUrl);
    this.from = from;
  }

  async send(message: EmailMessage): Promise<{ id: string }> {
    const info = await this.transport.sendMail({ from: this.from, ...message });
    return { id: String(info.messageId) };
  }
}
