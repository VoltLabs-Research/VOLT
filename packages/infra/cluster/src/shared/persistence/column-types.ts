import type { ColumnOptions, ColumnType } from 'typeorm';
import { getDatabaseDialect } from '@shared/persistence/dialect';

const dialect = getDatabaseDialect();

export const JSON_COLUMN_TYPE: ColumnType = dialect === 'sqlite' ? 'simple-json' : 'jsonb';

export const TIMESTAMP_COLUMN_TYPE: ColumnType = dialect === 'sqlite' ? 'datetime' : 'timestamptz';

// Postgres returns bigint as a string; the columns that use this hold values well inside a double.
export const BIG_INTEGER_NUMBER_COLUMN: ColumnOptions = {
    type: dialect === 'sqlite' ? 'integer' : 'bigint',
    transformer: {
        to: (value: number): number => value,
        from: (value: string | number): number => Number(value)
    }
};

export const AUTO_INCREMENT_COLUMN_TYPE: 'integer' | 'bigint' = dialect === 'sqlite' ? 'integer' : 'bigint';

// On Postgres the default is the value itself. TypeORM 1.x compares a jsonb default as JSON when it
// is a value, but compares a function's SQL ('{}'::jsonb) with the stored default after stripping
// its cast ('{}'), so a function default never matched and was set again on every boot.
export const jsonColumnDefault = (literal: string): (() => string) | object =>
    dialect === 'sqlite'
        ? () => `'${literal}'`
        : JSON.parse(literal) as object;
