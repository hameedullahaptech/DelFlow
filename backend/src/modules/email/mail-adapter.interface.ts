export interface PasswordResetMessage {
  to: string;
  userName: string;
  resetUrl: string;
  expiresAt: string;
}

export interface NotificationMessage {
  to: string;
  kind: 'task' | 'mention' | 'notification';
  subject: string;
  text: string;
  html: string;
}

export interface MailAdapter {
  readonly name: string;
  sendPasswordReset(message: PasswordResetMessage): Promise<void>;
  sendNotification(message: NotificationMessage): Promise<void>;
}

export interface DevelopmentMailMessage {
  id: string;
  sentAt: string;
  to: string;
  kind?: 'password-reset' | 'task' | 'mention' | 'notification';
  userName?: string;
  resetUrl?: string;
  expiresAt?: string;
  subject?: string;
  text?: string;
  html?: string;
}
