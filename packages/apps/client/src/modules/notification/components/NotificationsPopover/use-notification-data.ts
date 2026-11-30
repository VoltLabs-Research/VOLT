import { SOCKET_NOTIFICATION_EVENTS } from '@/modules/socket/events/notification';
import useSocketEvent from '@/modules/socket/hooks/use-socket-event';
import { showPromise } from '@/shared/ui/hooks/toast';
import { notificationRoutes } from '@volt/contracts/modules/notification/routes';
import { updateData } from '@pollium/readable-react/query/data';
import { useMutation } from '@pollium/readable-react/query/useMutation';
import { usePages } from '@pollium/readable-react/query/usePages';
import type { Notification } from '@volt/contracts/modules/notification/domain';

const PAGE_LIMIT = 20;

const useNotificationData = () => {
    const pages = usePages(notificationRoutes.list, {}, { limit: PAGE_LIMIT });

    // A notification pushed over the socket goes on top; one already loaded is moved there.
    useSocketEvent<Notification>(SOCKET_NOTIFICATION_EVENTS.RECEIVED, (notification) => {
        pages.set((items) => [notification, ...items.filter((each) => each._id !== notification._id)]);
    });

    // The PATCH refreshes /api/notifications; the badge clears before that answer lands.
    const markAllRead = useMutation(notificationRoutes.markAllRead, {
        optimistic: () => updateData(notificationRoutes.list, (page) => ({
            ...page,
            items: page.items.map((notification) => ({ ...notification, read: true }))
        }))
    });

    const notifications = pages.items;

    return {
        notifications,
        unreadCount: notifications.filter((notification) => !notification.read).length,
        fetchNotifications: pages.reload,
        loadMore: () => {
            if (!pages.loadingMore && pages.hasMore) pages.loadMore();
        },
        markAllAsRead: () => {
            void showPromise(markAllRead.run(), {
                loading: { title: 'Marking notifications as read...' },
                success: { title: 'All notifications marked as read' },
                error: { title: 'Failed to mark notifications as read' }
            }).catch(() => undefined);
        },
        isMarkingAllAsRead: markAllRead.loading,
        hasMore: pages.hasMore,
        isLoading: pages.loading && pages.data === null,
        isLoadingMore: pages.loadingMore
    };
};

export default useNotificationData;
