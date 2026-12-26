import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

const PAGE_SIZE = 30;

@Injectable()
export class NotificationsService {
  constructor(private prisma: PrismaService) {}

  create(db: Prisma.TransactionClient, data: Prisma.NotificationUncheckedCreateInput) {
    return db.notification.create({ data });
  }

  async findForUser(orgId: string, userId: string) {
    const visible = this.visibleTo(orgId, userId);
    const [notifications, unread] = await Promise.all([
      this.prisma.notification.findMany({
        where: visible,
        orderBy: { createdAt: 'desc' },
        take: PAGE_SIZE,
        include: { reads: { where: { userId }, select: { userId: true } } },
      }),
      this.prisma.notification.count({ where: { ...visible, reads: { none: { userId } } } }),
    ]);

    return {
      unread,
      items: notifications.map(({ id, kind, title, message, createdAt, reads }) => ({
        id,
        kind,
        title,
        message,
        createdAt,
        read: reads.length > 0,
      })),
    };
  }

  /** Marks one notification as read, or all of them without an id. */
  async markRead(orgId: string, userId: string, id?: string) {
    const unread = await this.prisma.notification.findMany({
      where: { ...this.visibleTo(orgId, userId), id, reads: { none: { userId } } },
      select: { id: true },
    });
    await this.prisma.notificationRead.createMany({
      data: unread.map((notification) => ({ notificationId: notification.id, userId })),
      skipDuplicates: true,
    });
    return { marked: unread.length };
  }

  // Nobody needs telling about their own entries.
  private visibleTo(organizationId: string, userId: string): Prisma.NotificationWhereInput {
    return { organizationId, OR: [{ actorId: null }, { actorId: { not: userId } }] };
  }
}
