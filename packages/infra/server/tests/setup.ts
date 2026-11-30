import pg from 'pg';

// Models read DATABASE_URL when they load and JwtTokenService reads SECRET_KEY when it is made, so the
// environment is set before any test file imports them. VOLT_TEST_DATABASE_URL runs the suite on a
// Postgres instead, one schema per pool.
const postgres = process.env.VOLT_TEST_DATABASE_URL;
const schema = `test_${process.env.VITEST_POOL_ID ?? '0'}`;

Object.assign(process.env, {
    DATABASE_URL: postgres ?? 'sqlite::memory:',
    ...(postgres ? { DATABASE_SCHEMA: schema } : {}),
    PORT: '0',
    CORS_ORIGIN: '*',
    SECRET_KEY: 'volt-server-tests-secret-key',
    VOLT_SECRET_ENCRYPTION_KEY: 'volt-server-tests-encryption-key',
    LOG_LEVEL: 'silent'
});

if (postgres) {
    const client = new pg.Client({ connectionString: postgres });
    await client.connect();
    await client.query(`CREATE SCHEMA IF NOT EXISTS "${schema}"`);
    await client.end();
}
