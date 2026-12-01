import { get, post } from '@pollium/readable-contracts/routing';
import type { SystemConfig, SystemUpdateStatus } from './domain';

export const systemRoutes = {
    config: get<SystemConfig>('/api/system/config'),
    update: get<SystemUpdateStatus>('/api/system/update'),
    applyUpdate: post<void, SystemUpdateStatus>('/api/system/update')
} as const;
