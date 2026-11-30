import { errorMessage } from '@shared/utilities/error-message';
import { randomUUID } from 'node:crypto';

import { loadConfig } from '@core/config/daemon';
import { connectPlaneLink, registerSignalHandlers, sendToParent } from '@shared/planes/plane-shared';
import { DaemonCommandErrors } from '@volt/contracts/modules/cluster/daemon-errors';
import {
    TEAM_CLUSTER_DAEMON_SOCKET_CHANNEL,
    type DaemonLink,
    type DaemonLinkCommandReply,
    type TeamClusterDaemonCommandRequest,
    type TeamClusterDaemonOutboundMessage
} from '@voltstack/daemon-cluster-client';
import type {
    ControlPlaneChildMessage,
    ControlPlaneParentMessage
} from '@shared/contracts/channel/control-plane-ipc';

const DEFAULT_COMMAND_TIMEOUT_MS = 180_000;

interface StreamPull {
    resolve: (chunk: Uint8Array | null) => void;
    reject: (error: Error) => void;
}

const config = loadConfig();
let link: DaemonLink | null = null;
const pendingInboundCommands = new Map<string, (reply: DaemonLinkCommandReply) => void>();
const streamPulls = new Map<string, StreamPull>();

const send = (message: ControlPlaneChildMessage): void => sendToParent(message);

// A stream answer's chunks live in the daemon process; each one is pulled from it only when the
// link's window has room, so the server's reader paces the daemon's source.
const pullStream = async function* (streamId: string): AsyncGenerator<Uint8Array> {
    while (true) {
        const chunk = await new Promise<Uint8Array | null>((resolve, reject) => {
            streamPulls.set(streamId, {
 resolve, reject 
});
            send({
 type: 'stream-pull', streamId 
});
        });
        if (chunk === null) return;
        yield chunk;
    }
};

const relayStream = (streamId: string): void => {
    link?.sendStream(streamId, pullStream(streamId))
        .catch((error: unknown) => {
            send({
 type: 'stream-cancel', streamId, message: errorMessage(error) 
});
        })
        .finally(() => streamPulls.delete(streamId));
};

const answerCommand = (request: TeamClusterDaemonCommandRequest): Promise<DaemonLinkCommandReply> => {
    const ipcRequestId = randomUUID();
    return new Promise((resolve) => {
        pendingInboundCommands.set(ipcRequestId, resolve);
        send({
            type: 'inbound-command',
            ipcRequestId,
            command: request.command,
            responseType: request.responseType,
            payload: request.payload,
            streamId: request.streamId
        });
    });
};

const failInboundCommands = (reason: string): void => {
    for (const resolve of pendingInboundCommands.values()) {
        resolve({
 answer: {
 ok: false, status: 503, error: DaemonCommandErrors.LinkLost(reason).message 
} 
});
    }
    pendingInboundCommands.clear();
    for (const pull of streamPulls.values()) {
        pull.reject(new Error(`Control plane link lost: ${reason}`));
    }
    streamPulls.clear();
};

const start = (): void => {
    link = connectPlaneLink(
        config,
        {
            channel: TEAM_CLUSTER_DAEMON_SOCKET_CHANNEL.Control,
            label: 'Control plane',
            notifyParent: true
        },
        { onLost: failInboundCommands }
    );

    link.answerCommands(answerCommand);
    link.onMessage((message) => {
        send({
 type: 'inbound-message', message 
});
    });
};

const stop = (): void => {
    failInboundCommands('stopped');
    link?.close();
    link = null;
};

const emit = (message: TeamClusterDaemonOutboundMessage): void => {
    link?.send(message);
};

process.on('message', (message: ControlPlaneParentMessage) => {
    switch (message.type) {
        case 'emit':
            emit(message.message);
            return;

        case 'send-command': {
            const activeLink = link;
            if (!activeLink) {
                send({
 type: 'send-command-result', ipcRequestId: message.ipcRequestId, ok: false, message: 'Control link is not running' 
});
                return;
            }
            activeLink.request(message.command, message.payload, message.timeoutMs ?? DEFAULT_COMMAND_TIMEOUT_MS)
                .then((data) => {
                    send({
 type: 'send-command-result', ipcRequestId: message.ipcRequestId, ok: true, data 
});
                })
                .catch((error: unknown) => {
                    send({
 type: 'send-command-result', ipcRequestId: message.ipcRequestId, ok: false, message: errorMessage(error) 
});
                });
            return;
        }

        case 'command-response': {
            const resolve = pendingInboundCommands.get(message.ipcRequestId);
            if (!resolve) return;
            pendingInboundCommands.delete(message.ipcRequestId);
            resolve({
 answer: message.answer, ...(message.body === undefined ? {} : { body: message.body }) 
});
            if (message.streamId) relayStream(message.streamId);
            return;
        }

        case 'stream-chunk':
        case 'stream-end': {
            const pull = streamPulls.get(message.streamId);
            if (!pull) return;
            streamPulls.delete(message.streamId);
            if (message.type === 'stream-chunk') pull.resolve(message.chunk);
            else if (message.error) pull.reject(new Error(message.error));
            else pull.resolve(null);
            return;
        }
    }
});

registerSignalHandlers(stop);

start();
