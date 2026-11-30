import { OnConnect, OnDisconnect } from '@pollium/readable/gateway/Gateway';
import { Connection } from '@pollium/readable/gateway/Connection';
import User from '@modules/auth/models/User';
import { BrowserChannel, BrowserGateway, type BrowserConnection } from '@modules/socket/services/browser-channel';
import { resolvePublicFileUrl } from '@shared/services/FilesystemStorageService';
import logger from '@shared/logger';

// Loads who a signed-in tab is before any of the channel's messages is handled; every gateway reads it
// from the connection's data.
@BrowserChannel()
export default class BrowserSessionGateway extends BrowserGateway{
    @OnConnect()
    async connected(@Connection() connection: BrowserConnection){
        const userId = connection.principal?.userId;
        if (!userId) {
            logger.debug(`@browser-channel - guest connected connectionId=${connection.id}`);
            return;
        }

        const user = await User.findOneBy({ id: userId });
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
        logger.debug(`@browser-channel - connected connectionId=${connection.id} userId=${user.id}`);
    }

    @OnDisconnect()
    disconnected(@Connection() connection: BrowserConnection){
        logger.debug(`@browser-channel - disconnected connectionId=${connection.id}`);
    }
}
