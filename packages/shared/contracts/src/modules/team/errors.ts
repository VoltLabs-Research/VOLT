import { defineErrors } from '@pollium/readable-contracts/errors';

export const TeamErrors = defineErrors({
    domain: 'Team',
    causes: {
        AccessDenied: 403,
        AlreadyMember: 400,
        IdRequired: 400,
        InviteCodeNotFound: 404,
        MembershipForbidden: 403,
        NotFound: 404,
        UserNotAMember: 400
    }
});

export const TeamMemberErrors = defineErrors({
    domain: 'TeamMember',
    causes: {
        NotFound: 404
    }
});

export const TeamRoleErrors = defineErrors({
    domain: 'TeamRole',
    causes: {
        IsSystem: 403,
        NotFound: 404
    }
});

export const TeamInvitationErrors = defineErrors({
    domain: 'TeamInvitation',
    causes: {
        AlreadyProcessed: 400,
        AlreadySent: 400,
        Expired: 400,
        InvalidUser: 403,
        NotFound: 404,
        UserAlreadyMember: 400
    }
});

export const TeamAIIntegrationErrors = defineErrors({
    domain: 'TeamAIIntegration',
    causes: {
        AlreadyExists: 400,
        ApiKeyRequired: 400,
        ModelUnsupported: 400,
        NotFound: 404,
        ProviderUnsupported: 400
    }
});

export const SecretKeyErrors = defineErrors({
    domain: 'SecretKey',
    causes: {
        Invalid: 401,
        NotFound: 404,
        Required: 403
    }
});

export const RbacErrors = defineErrors({
    domain: 'RBAC',
    causes: {
        InsufficientPermissions: 403
    }
});
