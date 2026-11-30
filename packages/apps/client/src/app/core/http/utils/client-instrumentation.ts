import { getClientTraceId, logInstrumentation } from './trace';
import { ApiError } from '@pollium/readable-react/http/ApiError';
import { session } from '@pollium/readable-react/session/session';
import { extractServerCode } from '@voltstack/voltclient';
import axios from 'axios';
import type { AxiosProgressEvent, AxiosRequestConfig } from 'axios';
import type { CredentialProvider, HttpClient, HttpRequest } from '@voltstack/voltclient';

interface CreateInstrumentedHttpClientOptions {
    baseUrl: string;
    credential?: CredentialProvider;
    timeout: number;
};

export const DEFAULT_HTTP_TIMEOUT_MS = 30_000;
const DISABLED_HTTP_TIMEOUT_MS = 0;
const SLOW_REQUEST_THRESHOLD_MS = 2_000;

// The codes Readable ends a session on when the api refuses the token it was sent.
const SESSION_ENDING_CODES = new Set(['Auth::Unauthorized', 'Auth::InvalidToken']);

export const createInstrumentedHttpClient = ({
    baseUrl,
    credential,
    timeout
}: CreateInstrumentedHttpClientOptions): HttpClient => {
    const api = axios.create({
        baseURL: baseUrl,
        withCredentials: true
    });

    api.interceptors.request.use(async (config) => {
        config.headers = config.headers ?? {};
        config.headers['x-trace-id'] = getClientTraceId();

        const token = credential ? await credential.getToken() : null;
        if (token) {
            config.headers.Authorization = `Bearer ${token}`;
        }

        return config;
    });

    return {
        async request<T>(request: HttpRequest): Promise<T> {
            const requestStart = performance.now();
            const sentToken = session.token;
            const explicitTimeoutMs = Reflect.get(request, 'timeoutMs') as number | undefined;
            const requestTimeoutMs = explicitTimeoutMs
                ?? (request.responseType === 'blob' || request.responseType === 'arraybuffer'
                    ? DISABLED_HTTP_TIMEOUT_MS
                    : timeout);

            const headers = { ...(request.headers ?? {}) };
            const hasExplicitContentType = headers['Content-Type'] !== undefined || headers['content-type'] !== undefined;

            if (request.body instanceof FormData) {
                delete headers['Content-Type'];
                delete headers['content-type'];
            } else if (request.body !== undefined && !hasExplicitContentType) {
                headers['Content-Type'] = 'application/json';
            }

            const config: AxiosRequestConfig = {
                method: request.method,
                url: request.url,
                params: request.query,
                data: request.body,
                headers,
                signal: request.signal,
                timeout: requestTimeoutMs,
                responseType: request.responseType ?? 'json',
                onUploadProgress: request.onUploadProgress
                    ? (event: AxiosProgressEvent) => {
                        request.onUploadProgress?.({
                            loaded: event.loaded,
                            total: event.total
                        });
                    }
                    : undefined
            };

            try {
                const response = await api.request<T>(config);
                const durationMs = performance.now() - requestStart;

                if (durationMs >= SLOW_REQUEST_THRESHOLD_MS) {
                    logInstrumentation('http.slow', durationMs, {
                        method: request.method,
                        url: request.url,
                        traceId: getClientTraceId()
                    });
                }

                if (response.status === 204 || response.headers['content-length'] === '0') {
                    return undefined as T;
                }

                return response.data;
            } catch (error) {
                if (error instanceof ApiError) {
                    throw error;
                }

                if (axios.isCancel(error)) {
                    throw error;
                }

                if (!axios.isAxiosError(error)) {
                    throw error;
                }

                if (error.code === 'ERR_CANCELED') {
                    throw error;
                }

                if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
                    const durationMs = performance.now() - requestStart;
                    logInstrumentation('http.timeout', durationMs, {
                        method: request.method,
                        url: request.url,
                        traceId: getClientTraceId()
                    }, true);
                    throw new ApiError(0, 'Network::Timeout', undefined, { cause: error });
                }

                if (!error.response) {
                    throw new ApiError(0, 'Network::Unreachable', undefined, { cause: error });
                }

                // The same error readable-react throws, so the app reads one kind of refusal.
                const { status, statusText, data } = error.response;
                const refused = new ApiError(status, extractServerCode(data) ?? statusText, data, { cause: error });
                if (status === 401 && sentToken !== null && SESSION_ENDING_CODES.has(refused.code)) {
                    session.end(sentToken);
                }
                throw refused;
            }
        }
    };
};
