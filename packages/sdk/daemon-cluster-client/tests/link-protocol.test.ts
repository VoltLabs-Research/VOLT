import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { daemonLinkProtocols, daemonLinkUrl, readDaemonLinkProtocols, TEAM_CLUSTER_DAEMON_LINK_PROTOCOL } from '../src/link/protocol';

const credentials = { teamClusterId: '0123456789abcdef01234567', daemonPassword: 'p@ss, word/=', plane: 'control' as const };

describe('daemon link protocol', () => {
    it('carries the credentials as subprotocol tokens and reads them back', () => {
        const protocols = daemonLinkProtocols(credentials);

        assert.equal(protocols[0], TEAM_CLUSTER_DAEMON_LINK_PROTOCOL);
        for (const protocol of protocols) assert.match(protocol, /^[A-Za-z0-9._-]+$/);
        assert.deepEqual(readDaemonLinkProtocols(protocols.join(', ')), credentials);
    });

    it('reads an offer without the link protocol, a plane or a password as none', () => {
        const [, cluster, plane, password] = daemonLinkProtocols(credentials);

        assert.equal(readDaemonLinkProtocols([cluster, plane, password].join(',')), null);
        assert.equal(readDaemonLinkProtocols([TEAM_CLUSTER_DAEMON_LINK_PROTOCOL, cluster, password].join(',')), null);
        assert.equal(readDaemonLinkProtocols([TEAM_CLUSTER_DAEMON_LINK_PROTOCOL, cluster, 'plane.other', password].join(',')), null);
        assert.equal(readDaemonLinkProtocols(undefined), null);
    });

    it('points at the channel under the server origin and its prefix', () => {
        assert.equal(daemonLinkUrl('https://volt.example/'), 'wss://volt.example/api/team-cluster-daemon');
        assert.equal(daemonLinkUrl('http://127.0.0.1:8100/volt?x=1'), 'ws://127.0.0.1:8100/volt/api/team-cluster-daemon');
    });
});
