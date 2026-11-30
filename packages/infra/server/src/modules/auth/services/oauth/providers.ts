import { OAuthProvider } from '@modules/auth/contracts/user';

// What VOLT keeps of a provider's account: who they are there, and what a new user starts with.
export interface OAuthProfile {
    id: string;
    email?: string;
    firstName?: string;
    lastName?: string;
    avatar?: string;
}

export interface OAuthProviderConfig {
    provider: OAuthProvider;
    envPrefix: string;
    authorizeUrl: string;
    tokenUrl: string;
    scope: string[];
    profile: (accessToken: string) => Promise<OAuthProfile>;
}

const getJson = async <T>(url: string, accessToken: string): Promise<T> => {
    const response = await fetch(url, {
        headers: {
            authorization: `Bearer ${accessToken}`,
            accept: 'application/json',
            'user-agent': 'volt-server'
        }
    });
    if (!response.ok) throw new Error(`${url} answered ${response.status}`);

    return await response.json() as T;
};

const splitName = (name: string | null | undefined): Pick<OAuthProfile, 'firstName' | 'lastName'> => {
    const [firstName, ...rest] = (name ?? '').trim().split(/\s+/);

    return {
        firstName: firstName || undefined,
        lastName: rest.join(' ') || undefined
    };
};

interface GitHubUser {
    id: number;
    name: string | null;
    email: string | null;
    avatar_url: string | null;
}

interface GitHubEmail {
    email: string;
    primary: boolean;
    verified: boolean;
}

// user:email reaches the private addresses too; the primary verified one is the account's.
const gitHubProfile = async (accessToken: string): Promise<OAuthProfile> => {
    const [user, emails] = await Promise.all([
        getJson<GitHubUser>('https://api.github.com/user', accessToken),
        getJson<GitHubEmail[]>('https://api.github.com/user/emails', accessToken)
    ]);
    const verified = emails.filter((entry) => entry.verified);

    return {
        id: String(user.id),
        email: verified.find((entry) => entry.primary)?.email ?? user.email ?? verified[0]?.email,
        ...splitName(user.name),
        avatar: user.avatar_url ?? undefined
    };
};

interface GoogleUser {
    sub: string;
    email?: string;
    given_name?: string;
    family_name?: string;
    picture?: string;
}

const googleProfile = async (accessToken: string): Promise<OAuthProfile> => {
    const user = await getJson<GoogleUser>('https://www.googleapis.com/oauth2/v3/userinfo', accessToken);

    return {
        id: user.sub,
        email: user.email,
        firstName: user.given_name,
        lastName: user.family_name,
        avatar: user.picture
    };
};

interface MicrosoftUser {
    id: string;
    mail?: string | null;
    userPrincipalName?: string | null;
    givenName?: string | null;
    surname?: string | null;
}

const microsoftProfile = async (accessToken: string): Promise<OAuthProfile> => {
    const user = await getJson<MicrosoftUser>('https://graph.microsoft.com/v1.0/me', accessToken);

    return {
        id: user.id,
        email: user.mail ?? user.userPrincipalName ?? undefined,
        firstName: user.givenName ?? undefined,
        lastName: user.surname ?? undefined
    };
};

export const OAUTH_PROVIDERS: Record<OAuthProvider, OAuthProviderConfig> = {
    [OAuthProvider.GitHub]: {
        provider: OAuthProvider.GitHub,
        envPrefix: 'GITHUB',
        authorizeUrl: 'https://github.com/login/oauth/authorize',
        tokenUrl: 'https://github.com/login/oauth/access_token',
        scope: ['user:email'],
        profile: gitHubProfile
    },
    [OAuthProvider.Google]: {
        provider: OAuthProvider.Google,
        envPrefix: 'GOOGLE',
        authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
        tokenUrl: 'https://oauth2.googleapis.com/token',
        scope: ['profile', 'email'],
        profile: googleProfile
    },
    [OAuthProvider.Microsoft]: {
        provider: OAuthProvider.Microsoft,
        envPrefix: 'MICROSOFT',
        authorizeUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
        tokenUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
        scope: ['user.read'],
        profile: microsoftProfile
    }
};

export const getConfiguredOAuthProviders = (): OAuthProvider[] =>
    Object.values(OAUTH_PROVIDERS)
        .filter(({ envPrefix }) => Boolean(process.env[`${envPrefix}_CLIENT_ID`]))
        .map(({ provider }) => provider);
