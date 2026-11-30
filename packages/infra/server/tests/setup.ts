// Models read DATABASE_URL when they load and JwtTokenService reads SECRET_KEY when it is made, so the
// environment is set before any test file imports them.
Object.assign(process.env, {
    DATABASE_URL: 'sqlite::memory:',
    PORT: '0',
    CORS_ORIGIN: '*',
    SECRET_KEY: 'volt-server-tests-secret-key',
    VOLT_SECRET_ENCRYPTION_KEY: 'volt-server-tests-encryption-key',
    LOG_LEVEL: 'silent'
});
