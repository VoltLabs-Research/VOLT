import { SQLITE_URL_SCHEME, dialectOf, type DatabaseDialect } from '@pollium/readable/database/dialect';
import { DAEMON_PATHS } from '@core/config/paths';

// A daemon with no DATABASE_URL keeps its state in a SQLite file under its own data folder.
export const resolveDatabaseUrl = (): string => process.env.DATABASE_URL || `${SQLITE_URL_SCHEME}${DAEMON_PATHS.database}`;

export const getDatabaseDialect = (): DatabaseDialect => dialectOf(resolveDatabaseUrl());
