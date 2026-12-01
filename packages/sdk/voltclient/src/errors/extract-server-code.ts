/**
 * The error code of a refused answer. A Readable server answers `{ error: 'Domain::Cause' }`,
 * or `{ error: 'Domain::Cause:detail' }` when it names what it refused.
 */
export default function extractServerCode(data: unknown): string | undefined {
    if (typeof data === 'string') return data || undefined;
    if (typeof data !== 'object' || data === null) return undefined;

    const { error } = data as { error?: unknown };
    return typeof error === 'string' && error !== '' ? error : undefined;
}

/** The per-field messages of a body the server refused (`{ error, errors: { field: message } }`). */
export const extractFieldErrors = (data: unknown): Record<string, string> => {
    if (typeof data !== 'object' || data === null) return {};

    const { errors } = data as { errors?: unknown };
    if (typeof errors !== 'object' || errors === null) return {};

    return Object.fromEntries(
        Object.entries(errors).filter((entry): entry is [string, string] => typeof entry[1] === 'string')
    );
};
