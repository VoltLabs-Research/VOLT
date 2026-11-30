import type { BaseEntity } from '../../shared/base';

export enum SessionActivityType{
    Login = 'login',
    Logout = 'logout',
    FailedLogin = 'failed_login',
    OAuthLogin = 'oauth_login',
    PasswordUpdate = 'password_update'
}

// A session record as the server shows it, whether it signed someone in or failed to.
export interface LoginActivityEntry extends BaseEntity{
    user: string;
    userAgent: string;
    ip: string;
    isActive: boolean;
    lastActivity: string;
    action: SessionActivityType;
    success: boolean;
    // Always false in the login activity, which is not read with the caller's token.
    isCurrent: boolean;
    browser: string;
    os: string;
    isMobile: boolean;
}

export interface ActiveSession extends LoginActivityEntry{
    isActive: true;
}

export interface GetLoginActivityResponse{
    activities: LoginActivityEntry[];
}

export interface RevokeAllSessionsResponse{
    revokedCount: number;
}
