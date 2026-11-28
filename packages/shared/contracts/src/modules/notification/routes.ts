import { get, patch } from '@pollium/readable-contracts/routing';
import type { Notification } from './domain';

export const notificationRoutes = {
    list: get<Notification>('/api/notifications'),
    markAllRead: patch<void, void>('/api/notifications/read-status')
} as const;
