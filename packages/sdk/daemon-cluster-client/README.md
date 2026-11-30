# @voltstack/daemon-cluster-client

Node.js SDK for cluster-daemon ↔ Volt server communication: HTTP enrollment,
the control link to the server's daemon gateway, the heartbeat loop, and inbound
command dispatch over the reverse channel.

## Install

```bash
npm install @voltstack/daemon-cluster-client
```

Node 22 or later: the link runs on Node's own `WebSocket`.

## Quick start

```ts
import { ClusterDaemonClient } from '@voltstack/daemon-cluster-client';

const client = new ClusterDaemonClient({
    serverUrl: 'https://cloud.voltlabs.io',
    credentials: {
        teamClusterId: process.env.TEAM_CLUSTER_ID!,
        daemonPassword: process.env.TEAM_CLUSTER_DAEMON_PASSWORD!,
        enrollmentToken: process.env.TEAM_CLUSTER_ENROLLMENT_TOKEN,
    },
    enrollment: { url: 'https://cloud.voltlabs.io/api/team-clusters/abc/healthcheck' },
});

// Register inbound command handlers once — they survive reconnections.
client.registerHandler('runtime.uninstall', {
    async handle(payload) {
        await uninstall(payload);
        return { data: { ok: true } };
    },
});

client.onError((err) => console.error(err.code, err.message));
await client.connect();
```

`connect()` performs enrollment (if an `enrollmentToken` is present, rotating the
daemon password), opens the control link and starts the heartbeat loop. It resolves
once the server has bound the link to the cluster, and rejects when the server
refuses the credentials (closed with `4401` and the error code), which is not retried.

## The link

Each daemon plane (`control`, `heartbeat`, `events`, `object-gateway`) is one
WebSocket to the server's Readable gateway at `/api/team-cluster-daemon`. The
credentials ride as subprotocol entries (`daemonLinkProtocols`), so the link
needs no headers and works with any WebSocket. `DaemonLink` is that connection:
it reconnects with backoff, queues what it sends while it reconnects (8192
frames by default), answers the server's `command` requests, and sends stream
answers chunk by chunk, each one a request the server acknowledges once it has
taken the bytes, so a slow reader holds the sender back. Bytes travel as
Readable binary frames (`[u32 BE header length][JSON header][bytes]`).

## Sending commands

`sendCommand(name, payload?, timeout?)` is a request to the server and resolves
with the data it answers. A refusal rejects with `COMMAND_REJECTED` and the
server's error code as the message; no answer in time rejects with `COMMAND_TIMEOUT`.

## Protocol types

The package also exports what both sides of the link share: the channel path, the
subprotocol codec, the frame types, service exposures, the object gateway's
headers, buckets and JSON bodies, and the runtime configuration (role, queue
concurrency, queue scope limits) with its defaults and apply payloads.

## Errors

All failures throw `DaemonClientError` with a discriminable `code`
(`DaemonClientErrorCode`): `ENROLLMENT_FAILED`, `SOCKET_CONNECTION_FAILED`,
`SOCKET_NOT_READY`, `COMMAND_TIMEOUT`, `COMMAND_REJECTED`, `HANDLER_ERROR`,
`EMIT_FAILED`, `HEARTBEAT_FAILED`. Switch on `code` rather than parsing messages.

## Develop

```bash
pnpm run build       # bundle to dist/ (ESM + CJS + d.ts)
pnpm run typecheck   # tsc --noEmit
pnpm test            # node:test suite over tests/
```
