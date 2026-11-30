# @voltstack/voltclient

Standalone HTTP client SDK for the VoltLabs API. Runs on Node.js 18+ and modern
browsers with no required dependencies (native `fetch`); an Axios adapter is an
optional peer dependency for upload-progress reporting.

## Install

```bash
npm install @voltstack/voltclient
# optional, only if you need onUploadProgress:
npm install axios
```

## Quick start

```ts
import { createVoltClient, pageInfo, pageQuery, secretKey } from '@voltstack/voltclient';

const root = createVoltClient('https://api.example.com/api', {
    credential: secretKey('vsk_xxx'),
});

// A team's routes are /teams/:teamId/<module>/...; scope a client to the team, then to a module:
const trajectories = root.withBasePath('/trajectories').withTeam(teamId);
const page = await trajectories.getPaginated('/', pageQuery(1, 50));   // { items, meta: { total, limit, offset } }
const { hasMore } = pageInfo(page.meta);
```

## Choosing an API layer

The client exposes three layers; pick the lowest one that fits:

1. **Raw** — `request` / `get` / `post` / `patch` / `delete` return the response untouched.
2. **Unwrappers** — `getUnwrapped`, `postUnwrapped`, … return the `data` of the server's
   `{ data }` answer; `getPaginated` returns `{ items, meta }` from `{ data, meta }`.
3. **Declarative services** — for many endpoints, describe them once with `createService`
   instead of hand-writing calls:

```ts
import { createService, get, post } from '@voltstack/voltclient';

const users = createService('/users', {
    list: get('/'),
    getById: get<{ id: string }, User>('/:id'),
    create: post<CreateUserInput, User>('/'),
}, createClientFactory);
```

Path params (`:id`) are filled from the argument object; the remaining fields
become the query string on GET/DELETE and the body on POST/PATCH.

## Authentication

A `CredentialProvider` returns a bearer token (sync or async). Presets:

- `staticToken(token)` / `secretKey('vsk_…')` — a fixed token.
- `dynamicToken(() => store.get())` — resolved per request (supports refresh).

## Behaviour notes

- **In-flight GET deduplication** is on by default: concurrent identical GETs share
  one request. Disable per client with `dedupeGetRequests: false` (recommended for
  server-side callers that want 1:1 request mapping).
- **Errors** are thrown as `ApiError`. The server answers `{ error: 'Domain::Cause' }`, or
  `'Domain::Cause:detail'` when it names what it refused: `err.code` is `Domain::Cause`,
  `err.detail` what followed, `err.fields` the per-field messages of a refused body, and
  `err.status` the HTTP status. A refusal with no body is `Http::<status>`; a server that
  never answered is `Network::Unreachable` or `Network::Timeout`. `err.isPermissionDenied()`
  is any 403. `err.getFriendlyMessage()` knows only the SDK's own codes; server codes are
  surfaced verbatim.
- **Pages** are asked for by `limit` and `offset`. `pageQuery(page, limit)` builds them from a
  page number, and `pageInfo(meta)` reads `{ page, totalPages, hasMore }` back. A server may add
  its own fields to `meta`.

## Upgrading from 1.x

2.0 speaks the answer format of Volt servers built on Readable, and cannot talk to older ones.

- Answers are `{ data }` and `{ data, meta: { total, limit, offset } }`; there is no `status`.
- `PaginatedResponse` is `{ items, meta }` (was `{ status, data, pagination, _meta }`); use
  `pageInfo(meta)` for `page`, `totalPages` and `hasMore`, and send `limit`/`offset` instead of
  `page`.
- `ApiError.code` no longer carries the detail (see `detail`); `fields` is new.
- `Network::ConnectionError` is now `Network::Unreachable`, `Internal::Server::Error` is
  `Server::Internal`, and a refusal with an unlisted status is `Http::<status>`.
- `isPermissionDenied()` is any 403 instead of a list of codes; `ApiError.isCodePermissionDenied`
  is gone.
- A team client (`withTeam`, `useRBAC`, the `teamId` option) asks for `/teams/:teamId/<base path>/...`,
  the server's layout, instead of `/<base path>/:teamId/...`.

## Develop

```bash
pnpm run build       # bundle to dist/ (ESM + CJS + d.ts)
pnpm run typecheck   # tsc --noEmit
pnpm test            # node:test suite over tests/
```
