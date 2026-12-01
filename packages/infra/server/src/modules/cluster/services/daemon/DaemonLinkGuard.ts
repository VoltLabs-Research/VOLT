import daemonCredentialGuard from '@modules/cluster/services/daemon/DaemonCredentialGuard';
import type { DaemonBinding } from '@modules/cluster/services/team-cluster/TeamClusterDaemonConnectionRegistry';
import type { MiddlewareFn } from '@pollium/readable/http/middleware';
import { readDaemonLinkProtocols } from '@voltstack/daemon-cluster-client';
import { ClusterDaemonErrors } from '@volt/contracts/modules/cluster/errors';
import type { FastifyRequest } from 'fastify';

const bindings = new WeakMap<FastifyRequest, DaemonBinding>();

// Signs a daemon plane in at the upgrade from the credentials it offers as subprotocols. The
// gateway runs it again every 30 s, so a rotated password or a deleted cluster closes the socket.
export const DaemonLinkRoute: MiddlewareFn = async (req) => {
    const credentials = readDaemonLinkProtocols(req.headers['sec-websocket-protocol']);
    if (!credentials) {
        throw ClusterDaemonErrors.Unauthorized();
    }

    await daemonCredentialGuard.requireByDaemonPassword(credentials.teamClusterId, credentials.daemonPassword);
    bindings.set(req, {
 teamClusterId: credentials.teamClusterId, plane: credentials.plane 
});
};

export const daemonBindingOf = (req: FastifyRequest): DaemonBinding => {
    const binding = bindings.get(req);
    if (!binding) {
        throw ClusterDaemonErrors.Unauthorized();
    }
    return binding;
};
