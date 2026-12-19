import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
import { AppConfigService } from '../../../config/app-config.service';
import type {
  MailAdapter,
  NotificationMessage,
  PasswordResetMessage,
} from '../mail-adapter.interface';
import { passwordResetTemplate } from '../templates/password-reset.template';

@Injectable()
export class SmtpMailAdapter implements MailAdapter {
  readonly name = 'smtp';
  private readonly transporter: Transporter;
  private readonly from: string;

  constructor(private readonly config: AppConfigService) {
    const smtp = this.config.smtp;
    this.transporter = createTransport({
      host: smtp.host,
      port: smtp.port ?? 587,
      secure: (smtp.port ?? 587) === 465,
      auth: smtp.user ? { user: smtp.user, pass: smtp.password ?? '' } : undefined,
    });
    this.from = smtp.from ?? `DelFlow <no-reply@localhost>`;
  }

  async sendPasswordReset(message: PasswordResetMessage): Promise<void> {
    try {
      await this.transporter.sendMail({
        from: this.from,
        to: message.to,
        subject: 'Reset your DelFlow password',
        text: `Use this link to reset your DelFlow password: ${message.resetUrl}\nIt expires at ${message.expiresAt}.`,
        html: passwordResetTemplate(message),
      });
    } catch {
      throw new ServiceUnavailableException('Email delivery is temporarily unavailable');
    }
  }

  async sendNotification(message: NotificationMessage): Promise<void> {
    try {
      await this.transporter.sendMail({
        from: this.from,
        to: message.to,
        subject: message.subject,
        text: message.text,
        html: message.html,
      });
    } catch {
      throw new ServiceUnavailableException('Email delivery is temporarily unavailable');
    }
  }
}
