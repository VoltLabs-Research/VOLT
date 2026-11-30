import { Action } from '@core/constants/permissions';
import { ErrorCodes } from '@core/constants/error-codes';
import { SystemRoles } from '@core/constants/system-roles';
import TeamMember from '@modules/team/models/TeamMember';
import type TeamRole from '@modules/team/models/TeamRole';
import { AuthenticationType } from '@shared/contracts/types/Principal';
import ApplicationError from '@shared/errors/ApplicationError';
import { HttpStatus } from '@shared/http/constants/HttpStatus';
import logger from '@shared/logger';
import type { MiddlewareFn } from '@pollium/readable/http/middleware';
import type { FastifyRequest } from 'fastify';

const METHOD_ACTION: Record<string, Action> = {
    GET: Action.READ,
    HEAD: Action.READ,
    POST: Action.CREATE,
    PUT: Action.UPDATE,
    PATCH: Action.UPDATE,
    DELETE: Action.DELETE
};

// A system role's permissions are the ones the code ships, whatever its stored copy says.
const rolePermissions = (role?: TeamRole | null): string[] => {
    if (!role) return [];
    if (!role.isSystem || !role.name) return role.permissions ?? [];

    return Object.values(SystemRoles).find((systemRole) => systemRole.name === role.name)?.permissions
        ?? role.permissions
        ?? [];
};

// Only the path names the team: a handler reads its team from @Param('teamId') and nowhere else, so
// the team checked here is the team the handler acts on, whatever a body or query says.
const requestTeamId = (req: FastifyRequest): string | undefined =>
    (req.params as Record<string, string | undefined>).teamId || undefined;

// Lets in a member of the route's team and gives the principal that member's permissions there. A
// secret key only ever reaches the team it belongs to.
export const teamMember: MiddlewareFn = async (req) => {
    const teamId = requestTeamId(req);
    if (!teamId) throw new ApplicationError(ErrorCodes.TEAM_ID_REQUIRED, ErrorCodes.TEAM_ID_REQUIRED, HttpStatus.BadRequest);

    const principal = req.principal;
    if (!principal) throw new ApplicationError(ErrorCodes.AUTHENTICATION_REQUIRED, ErrorCodes.AUTHENTICATION_REQUIRED, HttpStatus.Unauthorized);

    if (principal.authType === AuthenticationType.SecretKey) {
        if (principal.secretKeyTeamId !== teamId) {
            throw new ApplicationError(ErrorCodes.TEAM_ACCESS_DENIED, ErrorCodes.TEAM_ACCESS_DENIED, HttpStatus.Forbidden);
        }
        return;
    }

    const member = await TeamMember.findOne({
        where: {
            user: principal.userId,
            team: teamId
        },
        relations: { roleRef: true }
    });
    if (!member) {
        throw new ApplicationError(ErrorCodes.TEAM_MEMBERSHIP_FORBIDDEN, ErrorCodes.TEAM_MEMBERSHIP_FORBIDDEN, HttpStatus.Forbidden);
    }

    principal.teamPermissions = rolePermissions(member.roleRef);
    logger.debug(`@team-member teamId=${teamId} userId=${principal.userId} permissionsCount=${principal.teamPermissions.length}`);
};

// A team member whose role grants `resource:action`, the action read from the method: GET and HEAD
// read, POST creates, PUT and PATCH update, DELETE deletes. `*` grants everything.
export const teamScoped = (resource: string): MiddlewareFn => async (req, reply) => {
    await teamMember(req, reply);

    const permission = `${resource}:${METHOD_ACTION[req.method] ?? Action.READ}`;
    const permissions = req.principal?.teamPermissions ?? [];
    if (permissions.includes('*') || permissions.includes(permission)) return;

    throw new ApplicationError(ErrorCodes.RBAC_INSUFFICIENT_PERMISSIONS, `Missing permission: ${permission}`, HttpStatus.Forbidden);
};
