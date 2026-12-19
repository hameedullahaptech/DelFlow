import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma/prisma.service';
import type {
  NotificationChannel,
  NotificationChannelResult,
  NotificationDelivery,
} from '../notification-channel.interface';

@Injectable()
export class InAppNotificationChannel implements NotificationChannel {
  readonly name = 'in-app';

  constructor(private readonly prisma: PrismaService) {}

  async deliver(input: NotificationDelivery): Promise<NotificationChannelResult> {
    const notification = await this.prisma.notification.create({
      data: {
        userId: input.userId,
        type: input.type,
        payload: input.payload as unknown as Prisma.InputJsonValue,
      },
      select: { id: true },
    });
    return { channel: this.name, delivered: true, notificationId: notification.id };
  }
}
