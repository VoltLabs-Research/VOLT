import { markApiErrorHandled, resolveErrorTitle } from '@/shared/errors/core/report-error';
import { sileo } from 'sileo';
import { createCrudToastOptions, type PromiseToastOptions } from '@/shared/ui/utils/toast-options';
import type { SileoOptions } from 'sileo';
import type { ErrorCopy } from '@pollium/readable-react/errors/copy';

interface SileoPromiseOptions<T = unknown> {
    loading: SileoOptions;
    success: SileoOptions | ((data: T) => SileoOptions);
    error: SileoOptions | ((err: unknown) => SileoOptions);
};

const DEFAULT_ERROR_DESCRIPTION = 'Please try again later.';

const buildErrorHandler = (base: SileoOptions, copy?: ErrorCopy) =>
    (err: unknown): SileoOptions => {
        markApiErrorHandled(err);

        const title = resolveErrorTitle(err, base.title ?? DEFAULT_ERROR_DESCRIPTION, copy);

        return {
            ...base,
            title,
            description: base.description ?? base.title ?? DEFAULT_ERROR_DESCRIPTION
        };
    };

export const showPromise = <T,>(
    promise: Promise<T> | (() => Promise<T>),
    opts: PromiseToastOptions<T>
): Promise<T> => {
    const sileoOpts: SileoPromiseOptions<T> = {
        loading: opts.loading,
        success: opts.success,
        error: buildErrorHandler(opts.error, opts.copy)
    };
    return sileo.promise(promise, sileoOpts);
};

export const runCrudMutation = <T,>(
    promise: Promise<T> | (() => Promise<T>),
    crud: Parameters<typeof createCrudToastOptions>[0]
): Promise<T> => showPromise(promise, createCrudToastOptions(crud));
