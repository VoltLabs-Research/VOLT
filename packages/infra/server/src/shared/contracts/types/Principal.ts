import type { TeamRole } from '@volt/contracts/modules/team/access';

export enum AuthenticationType {
    User = 'user',
    SecretKey = 'secret-key'
}

// What VOLT's sign-in puts on every request it lets in, beside the user Readable reads. A secret key
// signs in as the user who made it, scoped to its team with the role it was given.
declare module '@pollium/readable/auth/sessions' {
    interface Principal {
        authType: AuthenticationType;
        token: string;
        sessionId?: string;
        secretKeyId?: string;
        secretKeyTeamId?: string;
        // The caller's role in the team the request is scoped to: a key's own role, or the one the
        // team guard reads for a user.
        teamRole?: TeamRole;
    }
}
