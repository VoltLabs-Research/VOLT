import { OnConnect, OnDisconnect, OnMessage } from '@pollium/readable/gateway/Gateway';
import { Connection } from '@pollium/readable/gateway/Connection';
import User from '@modules/auth/models/User';
import { BrowserChannel, BrowserGateway, type BrowserConnection } from '@shared/realtime/browser-channel';
import { resolvePublicFileUrl } from '@shared/services/FilesystemStorageService';
import { AuthErrors } from '@volt/contracts/modules/auth/errors';
import logger from '@shared/logger';

const loadUser = async (connection: BrowserConnection): Promise<void> => {
    const userId = connection.principal?.userId;
    const user = userId ? await User.findOneBy({ id: userId }) : null;
    if (!user) return;

    connection.data.user = {
        _id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        avatar: resolvePublicFileUrl(user.avatar),
        teams: user.teams ?? [],
        role: user.role
    };
};

// Loads who a signed-in tab is before any of the channel's messages is handled; every gateway reads it
// from the connection's data.
@BrowserChannel()
export default class BrowserSessionGateway extends BrowserGateway{
    @OnConnect()
    async connected(@Connection() connection: BrowserConnection){
        await loadUser(connection);
        logger.debug(`@browser-channel - connected connectionId=${connection.id} userId=${connection.data.user?._id ?? 'guest'}`);
    }

    // Reads the user again: a team joined since the tab connected is then one its rooms let in.
    @OnMessage('session:refresh')
    async refresh(@Connection() connection: BrowserConnection): Promise<void>{
        if (!connection.principal) throw AuthErrors.Unauthorized();
        await loadUser(connection);
    }

    @OnDisconnect()
    disconnected(@Connection() connection: BrowserConnection){
        logger.debug(`@browser-channel - disconnected connectionId=${connection.id}`);
    }
}
