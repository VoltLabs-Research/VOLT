import { get, del } from '@pollium/readable-contracts/routing';
import type {
    ActiveSession,
    GetLoginActivityResponse,
    RevokeAllSessionsResponse
} from './domain';
import type { LoginActivityQuery } from './http';

export const sessionRoutes = {
    getActiveSessions: get<ActiveSession[]>('/api/sessions'),
    getLoginActivity: get<GetLoginActivityResponse, LoginActivityQuery>('/api/sessions/activity'),
    revokeSession: del('/api/sessions/:sessionId'),
    revokeAllSessions: del<RevokeAllSessionsResponse>('/api/sessions')
} as const;
