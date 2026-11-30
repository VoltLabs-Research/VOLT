import { useApp } from '@pollium/readable/testing/harness';
import { createApp } from '@/app';

// The app each suite runs: on SQLite, or in its pool's schema of VOLT_TEST_DATABASE_URL (tests/setup.ts).
export const useVoltApp = () => useApp({
    createApp: () => createApp(),
    schema: process.env.DATABASE_SCHEMA
});
