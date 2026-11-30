export enum AuthenticationType {
    User = 'user',
    SecretKey = 'secret-key'
}

// What VOLT's sign-in puts on every request it lets in, beside the user Readable reads. A secret key
// signs in as the user who made it, scoped to its team with its role's permissions.
declare module '@pollium/readable/auth/sessions' {
    interface Principal {
        authType: AuthenticationType;
        token: string;
        sessionId?: string;
        secretKeyId?: string;
        secretKeyTeamId?: string;
        secretKeyRoleId?: string;
        teamPermissions: string[];
    }
}
