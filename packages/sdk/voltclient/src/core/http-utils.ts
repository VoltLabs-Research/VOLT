import type { HttpQuery } from './HttpClient';

// The code of a refusal whose body names none: `Http::<status>`.
export const getHttpFallbackCode = (status: number): string => `Http::${status}`;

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
