import { TEAM_CLUSTER_DAEMON_SOCKET_CHANNEL, type TeamClusterDaemonSocketChannel } from '../contracts/reverseChannel';

// The Readable gateway every daemon plane connects to. Each plane is its own connection on it.
export const TEAM_CLUSTER_DAEMON_CHANNEL_PATH = '/api/team-cluster-daemon';

// Offered first, so it is the subprotocol the server selects and echoes: the credentials offered
// after it never come back in the handshake answer.
export const TEAM_CLUSTER_DAEMON_LINK_PROTOCOL = 'volt-daemon.v1';

export const TEAM_CLUSTER_DAEMON_LINK = Object.freeze({
    // Server to daemon, once the connection is bound to its cluster and plane.
    Registered: 'registered',
    // Server to daemon request: a TeamClusterDaemonCommandRequest, answered with a TeamClusterDaemonCommandAnswer.
    Command: 'command',
    // Daemon to server request: a chunk of a stream answer, answered once the server has taken it.
    Stream: 'stream'
});

export interface TeamClusterDaemonLinkCredentials {
    teamClusterId: string;
    daemonPassword: string;
    plane: TeamClusterDaemonSocketChannel;
}

export interface TeamClusterDaemonRegisteredFrame {
    teamClusterId: string;
    plane: TeamClusterDaemonSocketChannel;
}

const CLUSTER_PREFIX = 'cluster.';
const PLANE_PREFIX = 'plane.';
const PASSWORD_PREFIX = 'password.';
const PLANES = new Set<string>(Object.values(TEAM_CLUSTER_DAEMON_SOCKET_CHANNEL));

// A browser-safe WebSocket carries no headers, so the credentials ride as subprotocol entries,
// which must be RFC 7230 tokens: the password goes base64url-encoded.
export const daemonLinkProtocols = ({ teamClusterId, daemonPassword, plane }: TeamClusterDaemonLinkCredentials): string[] => [
    TEAM_CLUSTER_DAEMON_LINK_PROTOCOL,
    `${CLUSTER_PREFIX}${teamClusterId}`,
    `${PLANE_PREFIX}${plane}`,
    `${PASSWORD_PREFIX}${Buffer.from(daemonPassword, 'utf8').toString('base64url')}`
];

const entryOf = (entries: string[], prefix: string): string | undefined => {
    const entry = entries.find((value) => value.startsWith(prefix));
    return entry === undefined ? undefined : entry.slice(prefix.length);
};

// Reads a `Sec-WebSocket-Protocol` header; null when it is not a complete daemon offer.
export const readDaemonLinkProtocols = (header: string | string[] | undefined): TeamClusterDaemonLinkCredentials | null => {
    const raw = Array.isArray(header) ? header.join(',') : header ?? '';
    const entries = raw.split(',').map((value) => value.trim()).filter(Boolean);
    if (!entries.includes(TEAM_CLUSTER_DAEMON_LINK_PROTOCOL)) return null;

    const teamClusterId = entryOf(entries, CLUSTER_PREFIX);
    const plane = entryOf(entries, PLANE_PREFIX);
    const password = entryOf(entries, PASSWORD_PREFIX);
    if (!teamClusterId || !plane || !PLANES.has(plane) || password === undefined) return null;

    return {
        teamClusterId,
        plane: plane as TeamClusterDaemonSocketChannel,
        daemonPassword: Buffer.from(password, 'base64url').toString('utf8')
    };
};

// The server's origin (any path under it kept, as a proxy prefix) as the channel's ws(s) URL.
export const daemonLinkUrl = (serverUrl: string): string => {
    const url = new URL(serverUrl);
    url.protocol = url.protocol === 'https:' || url.protocol === 'wss:' ? 'wss:' : 'ws:';
    url.pathname = `${url.pathname.replace(/\/+$/, '')}${TEAM_CLUSTER_DAEMON_CHANNEL_PATH}`;
    url.search = '';
    url.hash = '';
    return url.toString();
};
