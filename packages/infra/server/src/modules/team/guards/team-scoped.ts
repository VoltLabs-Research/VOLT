import TeamMember from '@modules/team/models/TeamMember';
import { AuthenticationType } from '@shared/contracts/types/Principal';
import logger from '@shared/logger';
import type { MiddlewareFn } from '@pollium/readable/http/middleware';
import { createParamDecorator, parseId } from '@pollium/readable/http/params';
import type { FastifyRequest } from 'fastify';
import { RbacErrors, TeamErrors } from '@volt/contracts/modules/team/errors';
import { AuthErrors } from '@volt/contracts/modules/auth/errors';
import {
    TeamAccess,
    hasTeamRole,
    requiredTeamRole,
    type TeamArea,
    type TeamRole
} from '@volt/contracts/modules/team/access';

const READ_METHODS = new Set(['GET', 'HEAD']);

// Only the path names the team: a handler reads its team from @IdParam('teamId') and nowhere else, so
// the team checked here is the team the handler acts on, whatever a body or query says. A team id
// that is not one is the request's fault, as the handler's @IdParam would say, not a membership to
// refuse.
const requestTeamId = (req: FastifyRequest): string | undefined => {
    const teamId = (req.params as Record<string, string | undefined>).teamId;
    return teamId ? parseId(teamId) : undefined;
};

// Lets in a member of the route's team and gives the principal that member's role there. A secret key
// only ever reaches the team it belongs to, with the role it was given.
export const teamMember: MiddlewareFn = async (req) => {
    const teamId = requestTeamId(req);
    if (!teamId) throw TeamErrors.IdRequired();

    const principal = req.principal;
    if (!principal) throw AuthErrors.Unauthorized();

    if (principal.authType === AuthenticationType.SecretKey) {
        if (principal.secretKeyTeamId !== teamId || !principal.teamRole) {
            throw TeamErrors.AccessDenied();
        }
        return;
    }

    // A route guarded twice (its controller's area and its own) reads the membership once: the role
    // set earlier in this request is for this same path's team.
    if (principal.teamRole) return;

    const member = await TeamMember.findOne({
        where: {
            user: principal.userId,
            team: teamId
        },
        select: {
            id: true,
            role: true
        }
    });
    if (!member) {
        throw TeamErrors.MembershipForbidden();
    }

    principal.teamRole = member.role;
    logger.debug(`@team-member teamId=${teamId} userId=${principal.userId} role=${member.role}`);
};

// A team member whose role may read (GET, HEAD) or change (anything else) the area. Which role that is
// comes from the table in @volt/contracts/modules/team/access; a refusal names it.
export const teamScoped = (area: TeamArea): MiddlewareFn => async (req, reply) => {
    await teamMember(req, reply);

    const required = requiredTeamRole(area, READ_METHODS.has(req.method) ? TeamAccess.Read : TeamAccess.Write);
    if (hasTeamRole(req.principal?.teamRole, required)) return;

    throw RbacErrors.InsufficientPermissions(required);
};

// The caller's role in the route's team. Only teamMember and teamScoped set it, so a route that reads
// it without one of them is a bug, not a caller to refuse.
export const CurrentTeamRole = (): ParameterDecorator => createParamDecorator((req): TeamRole => {
    const role = req.principal?.teamRole;
    if (!role) throw new Error('CurrentTeamRole read on a route without the team guard');
    return role;
});
