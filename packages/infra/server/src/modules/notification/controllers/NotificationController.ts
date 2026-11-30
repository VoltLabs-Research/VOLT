import { Route } from '@pollium/readable/http/Controller';
import { Pagination, type Page } from '@pollium/readable/http/params';
import { AuthenticatedController } from '@pollium/readable/auth/guards';
import { CurrentUser } from '@pollium/readable/auth/params';
import notificationService, { NOTIFICATION_PAGE } from '@modules/notification/services/NotificationService';
import { notificationRoutes } from '@volt/contracts/modules/notification/routes';

export default class NotificationController extends AuthenticatedController {
    @Route(notificationRoutes.list)
    list(
        @CurrentUser() userId: string,
        @Pagination(NOTIFICATION_PAGE) page: Page
    ){
        return notificationService.getMyNotifications(userId, page);
    }

    @Route(notificationRoutes.markAllRead)
    async markAllRead(@CurrentUser() userId: string) {
        await notificationService.markAllAsRead(userId);
    }
}
