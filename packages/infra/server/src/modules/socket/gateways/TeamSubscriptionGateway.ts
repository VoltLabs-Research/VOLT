import { OnMessage, Payload } from '@pollium/readable/gateway/Gateway';
import { Connection } from '@pollium/readable/gateway/Connection';
import { BrowserChannel, BrowserGateway, type BrowserConnection } from '@shared/realtime/browser-channel';
import { teamRoom, teamSubscriptions } from '@shared/realtime/team-subscription';
import { isTeamMember } from '@modules/team/services/team/team-membership-guard';
import { addTeamToUser } from '@modules/team/services/team/user-team-links';
import { AuthErrors } from '@volt/contracts/modules/auth/errors';
import { TeamErrors } from '@volt/contracts/modules/team/errors';
import type { SubscribeToTeamMessage } from '@volt/contracts/modules/socket/gateway';

// A tab's selected team: it joins the team's room, where the team's domain events, jobs and presence go.
@BrowserChannel()
export default class TeamSubscriptionGateway extends BrowserGateway{
    @OnMessage('subscribe_to_team')
    async subscribe(@Connection() connection: BrowserConnection, @Payload() { teamId, previousTeamId }: SubscribeToTeamMessage){
        const user = connection.data.user;
        if (!user) throw AuthErrors.Unauthorized();
        if (!await isTeamMember(teamId, user._id)) throw TeamErrors.MembershipForbidden();

        // A team joined since the tab connected (an invitation accepted) is added to the snapshot the
        // other gateways check, and to the user's own list when an older write missed it.
        if (!user.teams.includes(teamId)) {
            await addTeamToUser(user._id, teamId);
            user.teams = [...user.teams, teamId];
        }

        const previous = previousTeamId ?? connection.data.currentTeamId;
        if (previous && previous !== teamId) this.connections.leave(connection, teamRoom(previous));

        this.connections.join(connection, teamRoom(teamId));
        connection.data.currentTeamId = teamId;

        await teamSubscriptions.notify({
            connection,
            teamId,
            previousTeamId: previous
        });
    }
}
