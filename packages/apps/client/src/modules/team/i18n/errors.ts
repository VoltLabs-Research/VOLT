import { copyFor } from '@pollium/readable-react/errors/copy';
import {
    RbacErrors,
    SecretKeyErrors,
    TeamAIIntegrationErrors,
    TeamErrors,
    TeamInvitationErrors,
    TeamMemberErrors,
    TeamRoleErrors
} from '@volt/contracts/modules/team/errors';

const NOT_ALLOWED = 'You do not have permission to do that in this team';

const teamTableCopy = copyFor(TeamErrors, {
    AccessDenied: NOT_ALLOWED,
    AlreadyMember: 'You are already a member of this team',
    IdRequired: 'Pick a team first',
    InviteCodeNotFound: 'That invite code does not exist or was turned off',
    MembershipForbidden: 'You are not a member of this team',
    NotFound: 'That team no longer exists',
    UserNotAMember: 'That user is not a member of this team'
});

const rbacCopy = copyFor(RbacErrors, {
    InsufficientPermissions: NOT_ALLOWED
});

/** What the team endpoints' own refusals say. */
export const teamCopy = teamTableCopy.with(rbacCopy);

export const teamMemberCopy = copyFor(TeamMemberErrors, {
    NotFound: 'That member is no longer in this team'
}).with(teamCopy);

export const teamRoleCopy = copyFor(TeamRoleErrors, {
    IsSystem: 'Built-in roles cannot be changed or deleted',
    NotFound: 'That role no longer exists'
}).with(teamCopy);

export const teamInvitationCopy = copyFor(TeamInvitationErrors, {
    AlreadyProcessed: 'This invitation was already answered',
    AlreadySent: 'That person already has a pending invitation',
    Expired: 'This invitation has expired; ask for a new one',
    InvalidUser: 'This invitation was sent to another account',
    NotFound: 'This invitation no longer exists',
    UserAlreadyMember: 'That person is already a member of this team'
}).with(teamCopy);

export const secretKeyCopy = copyFor(SecretKeyErrors, {
    Invalid: 'That secret key is not valid',
    NotFound: 'That secret key no longer exists',
    Required: 'A secret key is required'
}).with(teamCopy);

export const teamAIIntegrationCopy = copyFor(TeamAIIntegrationErrors, {
    AlreadyExists: 'That provider is already connected',
    ApiKeyRequired: 'Enter an API key for this provider',
    ModelUnsupported: 'That model is not available from this provider',
    NotFound: 'That integration no longer exists',
    ProviderUnsupported: 'That provider is not supported'
}).with(teamCopy);
