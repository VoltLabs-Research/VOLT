import type { BaseEntity } from '../../shared/base';

export type OAuthProviderId = 'github' | 'microsoft' | 'google';

export type UserRoleId = 'admin' | 'user';

export interface User extends BaseEntity{
    email: string;
    firstName?: string;
    lastName?: string;
    avatar?: string | null;
    role?: UserRoleId;
    teams?: string[];
    analyses?: string[];
    lastSeenAt?: string | null;
    isOnline?: boolean;
    passwordChangedAt?: string | null;
}

export type Account = User & { fullName: string };

export interface AuthSession{
    token: string;
    user: User;
}

export interface GuestIdentity{
    firstName: string;
    lastName: string;
    avatar: string;
}

export interface PasswordInfo{
    hasPassword: boolean;
    lastChanged?: string;
}

export interface CheckEmailResponse{
    exists: boolean;
}

export interface OAuthProviders{
    providers: OAuthProviderId[];
}
