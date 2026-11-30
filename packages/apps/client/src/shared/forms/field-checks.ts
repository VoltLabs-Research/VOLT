import type { Validation } from '@pollium/readable-react/forms/messages';

type FieldCheck = string | false | null | undefined;

/**
 * A form's own checks in the shape useForm's `validate` answers: each field names its message when
 * it fails, or anything falsy when it passes.
 *
 * `validate: (values) => fieldChecks({ password: values.password.length < 8 && 'At least 8 characters' })`
 */
export const fieldChecks = (checks: Readonly<Record<string, FieldCheck>>): Validation => {
    const errors = Object.entries(checks)
        .filter((check): check is [string, string] => typeof check[1] === 'string')
        .map(([field, description]) => ({ path: `$input.${field}`, expected: 'valid', value: null, description }));

    return errors.length === 0 ? { success: true } : { success: false, errors };
};
