import type { Endpoint } from '@pollium/readable-contracts/routing';

// readable-react fills a path with `pathOf`, which reads the web app's path defaults; the desktop app
// and the local stack call the server without readable-react, so they fill it here.
export const buildPath = (endpoint: Pick<Endpoint, 'path'>, params: Record<string, string> = {}): string => {
    return endpoint.path.replace(/:([A-Za-z0-9_]+)/g, (_match, name: string) => {
        const value = params[name];
        if (value === undefined || value === '') {
            throw new Error(`buildPath: missing value for ":${name}" in "${endpoint.path}"`);
        }

        return encodeURIComponent(value);
    });
};
