import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

const source = (folder: string): string => fileURLToPath(new URL(`./src/${folder}`, import.meta.url));

export default defineConfig({
    resolve: {
        alias: {
            '@core': source('core'),
            '@modules': source('modules'),
            '@shared': source('shared')
        }
    },
    test: {
        include: ['src/**/*.test.ts'],
        server: { deps: { inline: ['@pollium/readable'] } }
    }
});
