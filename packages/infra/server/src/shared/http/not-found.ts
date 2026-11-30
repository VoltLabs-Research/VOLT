import { RequestErrors, defineErrors } from '@pollium/readable-contracts/errors';
import type { FastifyInstance } from 'fastify';

// Readable leaves an unknown route to Fastify, which answers { message, error, statusCode }. Until
// Readable has a not-found code of its own, VOLT answers it as Readable answers any other refusal.
export const UnknownRouteErrors = defineErrors({
    domain: RequestErrors.domain,
    causes: { NotFound: 404 }
});

export const answerUnknownRoutes = (app: FastifyInstance): void => {
    app.setNotFoundHandler(() => {
        throw UnknownRouteErrors.NotFound();
    });
};
