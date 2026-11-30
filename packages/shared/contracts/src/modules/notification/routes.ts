import { get, patch } from '@pollium/readable-contracts/routing';
import type { PageOf } from '@pollium/readable-contracts/http';
import type { Notification } from './domain';

export const notificationRoutes = {
    list: get<PageOf<Notification>>('/api/notifications'),
    markAllRead: patch<void, void>('/api/notifications/read-status')
} as const;
