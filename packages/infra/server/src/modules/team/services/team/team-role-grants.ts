import { RbacErrors } from '@volt/contracts/modules/team/errors';
import { hasTeamRole, type TeamRole } from '@volt/contracts/modules/team/access';

// Nobody hands out a role above their own, so an Admin cannot make an Owner. The refusal names the
// role it would take.
export const assertCanGrantTeamRole = (actorRole: TeamRole, role: TeamRole): void => {
    if (!hasTeamRole(actorRole, role)) {
        throw RbacErrors.InsufficientPermissions(role);
    }
};

// Nobody changes or removes a member who ranks above them.
export const assertCanManageTeamMember = (actorRole: TeamRole, memberRole: TeamRole): void => {
    if (!hasTeamRole(actorRole, memberRole)) {
        throw RbacErrors.InsufficientPermissions(memberRole);
    }
};
