import type { DataSource } from 'typeorm';
import logger from '@shared/logger';

// Tables no entity maps any more. synchronize never drops a table, so their rows would outlive
// the feature that wrote them. Ordered so that a table goes before the tables it references.
const RETIRED_TABLES = ['ai_messages', 'ai_conversations', 'domain_event_spool', 'team_roles'];

export const dropRetiredTables = async (dataSource: DataSource): Promise<void> => {
    const runner = dataSource.createQueryRunner();
    // A retired table may still be referenced by a foreign key synchronize did not drop (it can be
    // off). SQLite would then delete the referencing rows with it, as their ON DELETE CASCADE says.
    const sqlite = dataSource.options.type === 'better-sqlite3';

    if(sqlite) await runner.query('PRAGMA foreign_keys = OFF');
    try{
        for(const table of RETIRED_TABLES){
            if(!await runner.hasTable(table)) continue;

            await runner.dropTable(table);
            logger.info(`@database: dropped retired table ${table}`);
        }
    }finally{
        if(sqlite) await runner.query('PRAGMA foreign_keys = ON');
        await runner.release();
    }
};
