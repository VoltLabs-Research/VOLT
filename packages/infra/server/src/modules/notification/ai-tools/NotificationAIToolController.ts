import typia from 'typia';
import AIToolController from '@shared/ai/AIToolController';
import { AITool, AIToolAccess } from '@shared/ai/tool';
import type { AIToolScope } from '@shared/contracts/types/AiToolScope';
import { parsePagination } from '@pollium/readable/http/params';
import notificationService, { NOTIFICATION_PAGE } from '@modules/notification/services/NotificationService';
import type { GetNotificationsInput } from '@volt/contracts/modules/notification/ai-tools';

export default class NotificationAIToolController extends AIToolController {
    @AITool({
        name: 'get_notifications',
        description: 'List the current user\'s notifications (newest first), optionally filtered to only unread ones.',
        parameters: typia.llm.parameters<GetNotificationsInput>(),
        validate: typia.createValidate<GetNotificationsInput>(),
        access: AIToolAccess.Read,
        permission: null
    })
    async getNotifications(input: GetNotificationsInput & AIToolScope) {
        const pageNumber = input.page ?? 1;
        const { items: data, total, page: { limit } } = await notificationService.getMyNotifications(input.userId, parsePagination({
            page: pageNumber,
            limit: input.limit ?? 20
        }, NOTIFICATION_PAGE));

        const unreadCount = data.reduce((count, notification) => count + (notification.read ? 0 : 1), 0);

        const notifications = input.unreadOnly
            ? data.filter((notification) => !notification.read)
            : data;

        return {
            summary: `Returned ${notifications.length} notification(s) (${unreadCount} unread on this page).`,
            data: {
                notifications,
                total,
                page: pageNumber,
                limit,
                totalPages: Math.ceil(total / limit)
            }
        };
    }
}
