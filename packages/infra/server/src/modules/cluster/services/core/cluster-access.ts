import User from '@modules/auth/models/User';
import bcryptPasswordHasher from '@modules/auth/services/BcryptPasswordHasher';
import TeamClusterEntity from '@modules/cluster/models/TeamCluster';
import { TeamClusterErrors } from '@volt/contracts/modules/cluster/errors';
import { AuthErrors, UserErrors } from '@volt/contracts/modules/auth/errors';

export const requireOwnedTeamCluster = async (
    teamClusterId: string,
    teamId: string
): Promise<TeamClusterEntity> => {
    const entity = await TeamClusterEntity.findOneBy({ id: teamClusterId });
    if (!entity || entity.team !== teamId) {
        throw TeamClusterErrors.NotFound();
    }

    return entity;
};

export const requireConfirmedPassword = async (userId: string, password: string): Promise<void> => {
    const user = await User.findOneBy({ id: userId });
    if (!user) {
        throw UserErrors.NotFound();
    }

    if (!user.password) {
        throw TeamClusterErrors.PasswordConfirmationUnavailable();
    }

    if (!await bcryptPasswordHasher.compare(password, user.password)) {
        throw AuthErrors.PasswordIncorrect();
    }
};
