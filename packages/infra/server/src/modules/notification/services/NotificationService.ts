import Notification from '@modules/notification/models/Notification';
import { paginate, type Page } from '@shared/persistence/paginate';

export const NOTIFICATION_PAGE = {
    defaultLimit: 100,
    maxLimit: 500
};

const toNotificationView = (notification: Notification) => ({
    _id: notification.id,
    recipient: notification.recipient,
    title: notification.title,
    content: notification.content,
    read: notification.read,
    link: notification.link ?? undefined,
    createdAt: notification.createdAt,
    updatedAt: notification.updatedAt
});

class NotificationService{
    async getMyNotifications(userId: string, page: Page){
        const [notifications, total] = await Notification.findAndCount({
            where: { recipient: userId },
            order: { createdAt: 'DESC' },
            skip: page.offset,
            take: page.limit
        });

        return paginate([notifications.map(toNotificationView), total], page);
    }

    async markAllAsRead(userId: string): Promise<void>{
        await Notification.update({
            recipient: userId,
            read: false
        }, { read: true });
    }

    async create(input: {
        recipient: string;
        title: string;
        content: string;
        link?: string;
    }){
        const notification = await Notification.create({
            ...input,
            link: input.link ?? null,
            read: false
        }).save();

        return toNotificationView(notification);
    }
}

export default new NotificationService();
