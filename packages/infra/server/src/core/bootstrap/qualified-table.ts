import type { DataSource } from 'typeorm';

// A table named in raw SQL, in the schema synchronize writes to. Postgres resolves a bare name through
// its search path, which misses that schema when DATABASE_SCHEMA names another; SQLite has none.
export const qualifiedTable = (dataSource: DataSource, table: string): string => {
    const { schema } = dataSource.driver as { schema?: string };
    return schema ? `"${schema}"."${table}"` : `"${table}"`;
};
