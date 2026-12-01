import { get, post, patch, del } from '@pollium/readable-contracts/routing';
import type { SignInInput, SignUpInput, UpdatePasswordInput, UpdateAccountInput } from './http';
import type {
    AuthSession,
    Account,
    CheckEmailResponse,
    OAuthProviders,
    GuestIdentity,
    PasswordInfo
} from './domain';

export const authRoutes = {
    signIn: post<SignInInput, AuthSession>('/api/auth/sessions'),
    // Ends the session the token belongs to, so signing out leaves no token that still signs in.
    signOut: del('/api/auth/sessions/current'),
    localSignIn: post<void, AuthSession>('/api/auth/sessions/local'),
    signUp: post<SignUpInput, AuthSession>('/api/auth/users'),
    checkEmail: get<CheckEmailResponse>('/api/auth/emails/:email/availability'),
    oauthProviders: get<OAuthProviders>('/api/auth/oauth/providers'),
    guestIdentity: get<GuestIdentity>('/api/auth/guest-identity'),
    passwordInfo: get<PasswordInfo>('/api/auth/password/info'),
    updatePassword: patch<UpdatePasswordInput, AuthSession>('/api/auth/me/password'),
    getMyAccount: get<Account>('/api/auth/me'),
    updateMyAccount: patch<UpdateAccountInput, Account>('/api/auth/me'),
    deleteMyAccount: del('/api/auth/me')
} as const;
