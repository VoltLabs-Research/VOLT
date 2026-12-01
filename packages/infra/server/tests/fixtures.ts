import User from '@modules/auth/models/User';
import Team from '@modules/team/models/Team';
import TeamMember from '@modules/team/models/TeamMember';
import secretKeyService from '@modules/team/services/SecretKeyService';
import teamService from '@modules/team/services/TeamService';
import { generateEntityId } from '@shared/persistence/entity-id';
import { TeamRole } from '@volt/contracts/modules/team/access';

export const createUser = (firstName = 'Ada'): Promise<User> => User.create({
    email: `${generateEntityId()}@example.test`,
    password: null,
    firstName,
    lastName: 'Lovelace'
}).save();

// A team as the app makes one, with its owner as a member.
export const createTeam = (ownerId: string, name = 'Lab'): Promise<Team> => teamService.create(ownerId, {
    name,
    description: ''
});

export const addMember = (teamId: string, userId: string, role: TeamRole = TeamRole.Member): Promise<TeamMember> => TeamMember.create({
    user: userId,
    team: teamId,
    role,
    joinedAt: new Date()
}).save();

// A key made by the team's owner, so any role may be given to it.
export const createSecretKey = async (teamId: string, createdBy: string, role: TeamRole = TeamRole.Viewer): Promise<string> => {
    const created = await secretKeyService.create(teamId, createdBy, TeamRole.Owner, {
        role,
        name: 'ci'
    });

    return created.secretKey;
};

export const bearer = (token: string): Record<string, string> => ({ authorization: `Bearer ${token}` });
