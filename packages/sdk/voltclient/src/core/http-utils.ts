import ApiError from '../errors/ApiError';
import extractServerCode, { extractFieldErrors } from '../errors/extract-server-code';
import type { HttpQuery } from './HttpClient';

// The code of a refusal whose body names none: `Http::<status>`.
export const getHttpFallbackCode = (status: number): string => `Http::${status}`;

// A refusal as either adapter reports it: the server's code, or `Http::<status>` when its body names none.
export const refusalError = (status: number, data: unknown, originalError: unknown): ApiError =>
    new ApiError(extractServerCode(data) ?? getHttpFallbackCode(status), status, originalError, { fields: extractFieldErrors(data) });

export const toParams = (query?: HttpQuery): URLSearchParams | undefined => {
    if (!query) return undefined;

    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) {
        if (v === undefined || v === null) continue;

        if (Array.isArray(v)) {
            v.forEach((x) => params.append(k, String(x)));
        } else {
            params.set(k, String(v));
        }
    }

    return params;
};
