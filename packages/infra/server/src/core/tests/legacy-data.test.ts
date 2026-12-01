import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { DataSource } from 'typeorm';
import { dropRetiredTables } from '@core/bootstrap/drop-retired-tables';
import { renameLegacyModelObjects } from '@core/bootstrap/rename-legacy-model-objects';
import { retireTeamRoles } from '@core/bootstrap/retire-team-roles';
import { TeamRole } from '@volt/contracts/modules/team/access';

// The rows an older server left behind, on a bare database of their own shape: each rewrite runs at
// every boot, so the second pass must change nothing.
describe('data left by older releases', () => {
    let dataSource: DataSource;

    beforeEach(async () => {
        dataSource = new DataSource({
            type: 'better-sqlite3',
            database: ':memory:'
        });
        await dataSource.initialize();
    });

    afterEach(async () => {
        await dataSource.destroy();
    });

    test('scene artifacts that point at zstd models move to the gzip names once', async () => {
        await dataSource.query('CREATE TABLE trajectory_scene_artifacts (id INTEGER PRIMARY KEY, "objectName" TEXT)');
        await dataSource.query(`INSERT INTO trajectory_scene_artifacts ("objectName") VALUES
            ('trajectory-a/analysis-b/glb/10/primary-exposure.glb.zst'),
            ('trajectory-a/analysis-b/glb/10/structure.glb.gz'),
            ('trajectory-a/analysis-b/charts/10/chart.png')`);

        await renameLegacyModelObjects(dataSource);
        await renameLegacyModelObjects(dataSource);

        const rows: Array<{ objectName: string }> = await dataSource.query('SELECT "objectName" FROM trajectory_scene_artifacts ORDER BY id');
        expect(rows.map((row) => row.objectName)).toEqual([
            'trajectory-a/analysis-b/glb/10/primary-exposure.glb.gz',
            'trajectory-a/analysis-b/glb/10/structure.glb.gz',
            'trajectory-a/analysis-b/charts/10/chart.png'
        ]);
    });

    test('role references become role keys, and team_roles goes without taking its members along', async () => {
        await dataSource.query('PRAGMA foreign_keys = ON');
        await dataSource.query('CREATE TABLE team_roles (id TEXT PRIMARY KEY, name TEXT, permissions TEXT, "isSystem" BOOLEAN)');
        await dataSource.query(`CREATE TABLE team_members (
            id TEXT PRIMARY KEY,
            role TEXT NOT NULL REFERENCES team_roles(id) ON DELETE CASCADE
        )`);
        await dataSource.query(`INSERT INTO team_roles VALUES
            ('r-owner', 'Owner', '*', 1),
            ('r-viewer', 'Viewer', 'trajectory:read', 1),
            ('r-editor', 'Editor', 'team:read,trajectory:read,trajectory:create,trajectory:update,trajectory:delete', 0),
            ('r-all', 'Everything', '*', 0)`);
        await dataSource.query(`INSERT INTO team_members VALUES
            ('m1', 'r-owner'), ('m2', 'r-viewer'), ('m3', 'r-editor'), ('m4', 'r-all')`);
        await dataSource.query('PRAGMA foreign_keys = OFF');
        await dataSource.query(`INSERT INTO team_members VALUES ('m5', 'r-gone')`);
        await dataSource.query('PRAGMA foreign_keys = ON');

        await retireTeamRoles(dataSource);
        await dropRetiredTables(dataSource);
        await retireTeamRoles(dataSource);

        const rows: Array<{ id: string; role: string }> = await dataSource.query('SELECT id, role FROM team_members ORDER BY id');
        expect(rows.map(({ id, role }) => [id, role])).toEqual([
            ['m1', TeamRole.Owner],
            ['m2', TeamRole.Viewer],
            // A custom role is the highest fixed role whose permissions it held in full.
            ['m3', TeamRole.Viewer],
            ['m4', TeamRole.Owner],
            // A reference to a role that was gone gets the least access.
            ['m5', TeamRole.Viewer]
        ]);
        expect(await dataSource.createQueryRunner().hasTable('team_roles')).toBe(false);
    });
});
