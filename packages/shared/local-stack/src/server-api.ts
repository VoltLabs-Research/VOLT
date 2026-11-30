import { buildPath } from '@volt/contracts/shared/routing';
import { baseCodeOf } from '@pollium/readable-contracts/errors';
import type { AuthErrors, ErrorCode } from '@pollium/readable-contracts/errors';
import type { ApiError, ApiResponse } from '@pollium/readable-contracts/http';
import type { Endpoint } from '@pollium/readable-contracts/routing';

// A refused request: its status and the server's `Domain::Cause` code, without the detail a
// `Domain::Cause:detail` adds (empty when the answer had none; the message keeps the whole code).
export class HttpError extends Error{
    constructor(
        public readonly status: number,
        public readonly code: string,
        message: string
    ){
        super(message);
    }
}

// The codes of a session the server no longer accepts (Readable's): no token, or one it refuses.
const SESSION_REFUSED = new Set<string>(['Auth::Unauthorized', 'Auth::InvalidToken'] satisfies ErrorCode<typeof AuthErrors>[]);

export const isSessionRefused = (error: unknown): boolean => error instanceof HttpError && error.status === 401 && SESSION_REFUSED.has(error.code);

export interface RequestOptions{
    params?: Record<string, string>;
    query?: Record<string, string>;
    body?: object;
    token?: string;
    attempts?: number;
    timeoutMs?: number;
}

const REQUEST_TIMEOUT_MS = 10_000;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const isObject = (payload: unknown): payload is Record<string, unknown> => typeof payload === 'object' && payload !== null;

const readCode = (payload: unknown): string => {
    if(!isObject(payload)) return '';
    const { error } = payload as Partial<ApiError>;
    return typeof error === 'string' ? error : '';
};

// `{ data }`, or `{ data, meta }` for a page, which reads as readable-react hands it: `{ items, meta }`.
const readAnswer = (payload: unknown): unknown => {
    if(!isObject(payload)) return undefined;
    const { data, meta } = payload as Partial<ApiResponse<unknown>>;
    return meta === undefined ? data : { items: data, meta };
};

// The server's API as the local stack calls it, outside the web app and readable-react: one request,
// retried while the server is still coming up.
export default class ServerApi{
    constructor(public readonly origin: string){}

    async request<T>(endpoint: Endpoint<never, unknown> | Endpoint<unknown, unknown>, options: RequestOptions = {}): Promise<T>{
        const path = buildPath(endpoint, options.params);
        const search = options.query ? `?${new URLSearchParams(options.query)}` : '';
        const url = `${this.origin}${path}${search}`;
        const { method } = endpoint;

        const headers: Record<string, string> = {};
        if(options.body) headers['Content-Type'] = 'application/json';
        if(options.token) headers.Authorization = `Bearer ${options.token}`;

        const attempts = options.attempts ?? (method === 'GET' ? 1 : 5);
        let lastErr: unknown;

        for(let attempt = 0; attempt < attempts; attempt++){
            let response: Response;
            let text: string;
            try{
                response = await fetch(url, {
                    method,
                    headers,
                    ...(options.body ? { body: JSON.stringify(options.body) } : {}),
                    signal: AbortSignal.timeout(options.timeoutMs ?? REQUEST_TIMEOUT_MS)
                });
                text = await response.text();
            }catch(err){
                lastErr = err;
                if(attempt < attempts - 1){
                    await sleep(1000);
                    continue;
                }
                throw err;
            }

            let payload: unknown = null;
            try{
                payload = text ? JSON.parse(text) : null;
            }catch{
                payload = null;
            }

            if(!response.ok){
                const code = readCode(payload);
                // What answered was not the API (a proxy, the service worker) when there is no code.
                const reason = code || text.slice(0, 200);
                throw new HttpError(response.status, code && baseCodeOf(code), `${method} ${path} → ${response.status} ${reason}`.replace(/\s+/g, ' ').trim());
            }

            return readAnswer(payload) as T;
        }

        throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
    }
};
