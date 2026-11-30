import type { ErrorCopy } from '@pollium/readable-react/errors/copy';

export enum ErrorSurface {
    Toast = 'toast',
    Silent = 'silent'
};

export interface UserFacingError {
    title: string;
    description?: string;
    surface: ErrorSurface;
};

export interface ReportErrorOptions {
    surface?: ErrorSurface;
    fallbackTitle?: string;
    fallbackDescription?: string;
    // The copy of the domain whose endpoint refused, from its error table.
    copy?: ErrorCopy;
};
