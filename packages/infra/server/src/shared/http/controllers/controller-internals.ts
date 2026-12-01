import { isRecord } from '@shared/utilities/type-guards';
import type { AuthenticatedRequest } from '@shared/contracts/types/AuthenticatedRequest';

const readUserAgent = (req: AuthenticatedRequest): string => {
    const userAgent = req.headers['user-agent'];

    return Array.isArray(userAgent) ? userAgent[0] ?? '' : userAgent ?? '';
};

const NUMERIC_REQUEST_KEYS = [
    'page',
    'limit',
    'timestep',
    'privatePort',
    'days',
    'range',
    'startValue',
    'endValue',
    'maxValues'
] as const;

const coerceNumericKeys = (source: Record<string, unknown>): Record<string, unknown> => {
    const coerced: Record<string, unknown> = { ...source };

    for (const key of NUMERIC_REQUEST_KEYS) {
        const value = coerced[key];

        if (typeof value === 'string' && value.trim() !== '') {
            const numeric = Number(value);

            if (!Number.isNaN(numeric)) {
                coerced[key] = numeric;
            }
        }
    }

    return coerced;
};

export const buildControllerParams = (
    req: AuthenticatedRequest,
    extendParams?: (
        req: AuthenticatedRequest,
        params: Record<string, unknown>
    ) => Record<string, unknown>
): Record<string, unknown> => {
    const bodyPayload = isRecord(req.body) ? req.body : {};
    const paramsPayload = coerceNumericKeys(req.params);
    const queryPayload = coerceNumericKeys(req.query);
    // The path ids are the ones the team and ownership guards checked, so nothing in the query or
    // body may replace them; neither may either one stand in for what authentication or the upload set.
    const baseParams: Record<string, unknown> = {
        ...queryPayload,
        ...bodyPayload,
        ...paramsPayload,
        data: bodyPayload,
        userId: req.userId,
        authenticatedUserId: req.userId,
        token: req.token,
        authType: req.authType,
        ip: req.ip || req.socket.remoteAddress || '',
        userAgent: readUserAgent(req),
        traceId: req.requestContext?.traceId,
        requestContext: req.requestContext,
        file: req.file,
        files: req.files,
        secretKeyId: req.secretKeyId,
        secretKeyTeamId: req.secretKeyTeamId
    };

    if (!extendParams) {
        return baseParams;
    }

    return extendParams(req, baseParams);
};
