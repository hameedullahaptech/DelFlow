import type { NotificationType } from '@prisma/client';
import type { NotificationPayload } from './notification-payload';

export interface NotificationDelivery {
  userId: string;
  notificationId?: string;
  type: NotificationType;
  payload: NotificationPayload;
  email?: string;
  userName?: string;
}

export interface NotificationChannelResult {
  channel: string;
  delivered: boolean;
  notificationId?: string;
}

export interface NotificationChannel {
  readonly name: string;
  deliver(input: NotificationDelivery): Promise<NotificationChannelResult>;
}
