import { DataSource } from 'typeorm';
import type { DataSourceOptions, EntitySchema, MixedList } from 'typeorm';
import { SQLITE_URL_SCHEME, resolveDatabaseDialect } from '@shared/persistence/dialect';

export type DatabaseEntities = MixedList<string | Function | EntitySchema>;

const getDatabaseUrl = (): string => {
    const url = process.env.DATABASE_URL;
    if(!url){
        throw new Error('DATABASE_URL environment variable is required');
    }

    return url;
};

// TypeORM 1.0 throws on null or undefined in a where; 0.3 dropped the condition. The queries were
// written for 0.3, so they keep its behaviour until each one is checked.
const WHERE_VALUES = { null: 'ignore', undefined: 'ignore' } as const;

const buildOptions = (url: string, entities: DatabaseEntities): DataSourceOptions => {
    if(resolveDatabaseDialect(url) === 'sqlite'){
        return {
            type: 'better-sqlite3',
            database: url.slice(SQLITE_URL_SCHEME.length),
            synchronize: true,
            entities,
            invalidWhereValuesBehavior: WHERE_VALUES
        };
    }

    // There are no migrations: the entities are the schema, in production too, as on the daemon.
    return {
        type: 'postgres',
        url,
        synchronize: true,
        entities,
        invalidWhereValuesBehavior: WHERE_VALUES,
        applicationName: 'volt',
        poolSize: 100
    };
};

export const createDataSource = (entities: DatabaseEntities): DataSource => new DataSource(buildOptions(getDatabaseUrl(), entities));
