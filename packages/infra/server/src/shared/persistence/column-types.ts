import type { ColumnType } from 'typeorm';
import { dialectOf } from '@pollium/readable/database/dialect';

// Read when a model's file is imported, as Readable reads its JSON columns.
const dialect = dialectOf(process.env.DATABASE_URL);

export const TIMESTAMP_COLUMN_TYPE: ColumnType = dialect === 'sqlite' ? 'datetime' : 'timestamptz';

export const AUTO_INCREMENT_COLUMN_TYPE: 'integer' | 'bigint' = dialect === 'sqlite' ? 'integer' : 'bigint';
