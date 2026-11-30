import { SystemRoleNames } from '@core/constants/system-roles';
import User from '@modules/auth/models/User';
import Team from '@modules/team/models/Team';
import TeamMember from '@modules/team/models/TeamMember';
import TeamRole from '@modules/team/models/TeamRole';
import secretKeyService from '@modules/team/services/SecretKeyService';
import teamService from '@modules/team/services/TeamService';
import { generateEntityId } from '@shared/persistence/entity-id';

export const createUser = (firstName = 'Ada'): Promise<User> => User.create({
    email: `${generateEntityId()}@example.test`,
    password: null,
    firstName,
    lastName: 'Lovelace'
}).save();

// A team as the app makes one: its system roles, and its owner as a member.
export const createTeam = (ownerId: string, name = 'Lab'): Promise<Team> => teamService.create(ownerId, {
    name,
    description: ''
});

const roleOf = (teamId: string, name: string): Promise<TeamRole> => TeamRole.findOneByOrFail({
    team: teamId,
    name
});

export const addMember = async (teamId: string, userId: string, roleName: string = SystemRoleNames.MEMBER): Promise<TeamMember> => TeamMember.create({
    user: userId,
    team: teamId,
    role: (await roleOf(teamId, roleName)).id,
    joinedAt: new Date()
}).save();

export const createSecretKey = async (teamId: string, createdBy: string, roleName: string = SystemRoleNames.VIEWER): Promise<string> => {
    const created = await secretKeyService.create(teamId, createdBy, {
        roleId: (await roleOf(teamId, roleName)).id,
        name: 'ci'
    });

    return created.secretKey;
};

export const bearer = (token: string): Record<string, string> => ({ authorization: `Bearer ${token}` });
