import path from 'node:path';
import { stringifySetCookie, type SerializeOptions } from 'cookie';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { ScriptingJupyterAccessGrant } from '@modules/scripting/services/ScriptingJupyterAccessGrant';
import { resolveServerBaseUrl } from '@shared/utilities/server-url';
import { TEAM_CLUSTER_SERVICE_EXPOSURE, type TeamClusterServiceExposure } from '@voltstack/daemon-cluster-client';

interface BuildJupyterProxyUrlInput {
    teamId: string;
    runtimeNotebookId: string;
    notebookPath?: string;
    daemonPath?: string;
    accessToken?: string;
}

interface JupyterProxyPathMatch {
    teamId: string;
    runtimeNotebookId: string;
}

export const JUPYTER_PROXY_BASE_PATH = '/api/jupyter';
export const JUPYTER_PROXY_ACCESS_TOKEN_QUERY_PARAM = 'access_token';
export const JUPYTER_PROXY_ACCESS_TOKEN_COOKIE_NAME = 'voltScriptingJupyterAccessToken';

const NOTEBOOK_ID_EXPOSURE_LABEL_KEY = 'volt.notebook.id';

export const findNotebookExposure = (
    exposures: TeamClusterServiceExposure[],
    runtimeNotebookId: string
): { exposure: TeamClusterServiceExposure; ready: boolean } | null => {
    const exposure = exposures.find(
        (candidate) => candidate.labels[NOTEBOOK_ID_EXPOSURE_LABEL_KEY] === runtimeNotebookId
    );

    if (!exposure) {
        return null;
    }

    return {
        exposure,
        ready: exposure.status === TEAM_CLUSTER_SERVICE_EXPOSURE.Status.Active
    };
};

export const PROXY_URL_ORIGIN = 'http://volt.local';


const resolveJupyterUiPath = (): string => {
    const configuredUiPath = process.env.JUPYTER_UI_PATH?.trim() || '/lab';
    const normalizedUiPath = configuredUiPath.startsWith('/') ? configuredUiPath : `/${configuredUiPath}`;

    return normalizedUiPath === '/doc' ? '/lab' : normalizedUiPath;
};

const resolveJupyterProxyTargetPath = (input: BuildJupyterProxyUrlInput): string => {
    if (input.daemonPath) {
        return input.daemonPath.startsWith('/') ? input.daemonPath : `/${input.daemonPath}`;
    }

    if (!input.notebookPath) {
        return '';
    }

    const encodedNotebookPath = input.notebookPath.split('/').map(encodeURIComponent).join('/');
    return path.posix.join(resolveJupyterUiPath(), 'tree', encodedNotebookPath);
};

export const buildJupyterProxyBasePath = (teamId: string, runtimeNotebookId: string): string => {
    return `${JUPYTER_PROXY_BASE_PATH}/${encodeURIComponent(teamId)}/notebooks/${encodeURIComponent(runtimeNotebookId)}`;
};

export const buildJupyterProxyUrl = (input: BuildJupyterProxyUrlInput): string => {
    const proxyTargetPath = resolveJupyterProxyTargetPath(input);
    const proxyUrl = new URL(
        `${buildJupyterProxyBasePath(input.teamId, input.runtimeNotebookId)}${proxyTargetPath}`,
        resolveServerBaseUrl()
    );

    if (input.accessToken) {
        proxyUrl.searchParams.set(JUPYTER_PROXY_ACCESS_TOKEN_QUERY_PARAM, input.accessToken);
    }

    return proxyUrl.toString();
};

export const matchJupyterProxyPath = (requestUrl: string): JupyterProxyPathMatch | null => {
    const url = new URL(requestUrl, PROXY_URL_ORIGIN);
    const match = url.pathname.match(/^\/api\/jupyter\/([^/]+)\/notebooks\/([^/]+)(\/.*)?$/);
    if (!match) {
        return null;
    }

    return {
        teamId: decodeURIComponent(match[1]),
        runtimeNotebookId: decodeURIComponent(match[2])
    };
};

// Behind a TLS proxy the request arrives as http; X-Forwarded-Proto says the browser used https.
const isSecureRequest = (req: FastifyRequest): boolean => {
    if (req.protocol === 'https') {
        return true;
    }

    const forwardedProtoHeader = req.headers['x-forwarded-proto'];
    const forwardedProto = Array.isArray(forwardedProtoHeader) ? forwardedProtoHeader[0] : forwardedProtoHeader;

    return forwardedProto?.split(',')[0]?.trim()?.toLowerCase() === 'https';
};

// The cookie the Jupyter proxy reads during the websocket upgrade, which carries no Authorization
// header. It is sent only to the notebook's own proxy path.
const accessCookie = (
    req: FastifyRequest,
    teamId: string,
    runtimeNotebookId: string,
    value: string,
    lifetime: Pick<SerializeOptions, 'maxAge' | 'expires'>
): string => stringifySetCookie(JUPYTER_PROXY_ACCESS_TOKEN_COOKIE_NAME, value, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureRequest(req),
    path: buildJupyterProxyBasePath(teamId, runtimeNotebookId),
    ...lifetime
});

export const setJupyterProxyAccessCookie = (
    req: FastifyRequest,
    reply: FastifyReply,
    accessGrant: ScriptingJupyterAccessGrant
): void => {
    const maxAgeSeconds = Math.floor(accessGrant.maxAgeMs / 1000);

    reply.header('set-cookie', accessCookie(req, accessGrant.teamId, accessGrant.runtimeNotebookId, accessGrant.token, {
        maxAge: maxAgeSeconds,
        expires: new Date(Date.now() + maxAgeSeconds * 1000)
    }));
};

export const clearJupyterProxyAccessCookie = (
    req: FastifyRequest,
    reply: FastifyReply,
    teamId: string,
    runtimeNotebookId: string
): void => {
    reply.header('set-cookie', accessCookie(req, teamId, runtimeNotebookId, '', {
        maxAge: 0,
        expires: new Date(0)
    }));
};
