import { getErrorMessage } from './error-codes';

const BASE_CODE = /^([^:]+::[^:]+)(?::(.*))?$/s;

export interface ApiErrorDetails{
    /** The per-field messages of a body the server refused. */
    fields?: Record<string, string>;
};

export default class ApiError extends Error {
    private handled = false;

    /** The code without its detail: `Trajectory::NotFound` for `Trajectory::NotFound:t-1`. */
    public readonly code: string;
    /** What followed the code, when the server named it. */
    public readonly detail: string | undefined;
    public readonly fields: Record<string, string>;

    constructor(
        rawCode: string,
        public readonly status?: number,
        public readonly originalError?: unknown,
        details: ApiErrorDetails = {}
    ) {
        const match = BASE_CODE.exec(rawCode);
        const code = match?.[1] ?? rawCode;
        super(getErrorMessage(code, code));
        Object.setPrototypeOf(this, new.target.prototype);
        this.name = 'ApiError';
        this.code = code;
        this.detail = match?.[2];
        this.fields = details.fields ?? {};
    }

    getFriendlyMessage(): string {
        return getErrorMessage(this.code, 'Unknown error');
    }

    markHandled(): void {
        this.handled = true;
    }

    isHandled(): boolean {
        return this.handled;
    }

    /** A server refuses what the caller may not do with 403, whatever its code. */
    isPermissionDenied(): boolean {
        return this.status === 403 || this.code === 'Http::403';
    }

    static isRBACError(err: unknown): boolean {
        return err instanceof ApiError && err.isPermissionDenied();
    }
};
