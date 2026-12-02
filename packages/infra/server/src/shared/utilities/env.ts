const readValidatedNumberEnv = (
    key: string,
    fallback: number,
    isValid: (value: number) => boolean,
    requirement: string
): number => {
    const rawValue = process.env[key]?.trim();
    if (!rawValue) {
        return fallback;
    }

    const value = Number(rawValue);
    if (!isValid(value)) {
        throw new Error(`${key} must be ${requirement}`);
    }

    return value;
};

export const readNumberEnv = (key: string, fallback: number): number => readValidatedNumberEnv(
    key,
    fallback,
    (value) => Number.isFinite(value) && value >= 0,
    'zero or a positive number'
);

export const readPositiveIntegerEnv = (key: string, fallback: number): number => readValidatedNumberEnv(
    key,
    fallback,
    (value) => Number.isInteger(value) && value > 0,
    'a positive integer'
);
