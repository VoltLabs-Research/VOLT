import { readableConfig } from '@pollium/readable/app/vite';
import { fileURLToPath } from 'node:url';

const source = (folder: string): string => fileURLToPath(new URL(`./src/${folder}`, import.meta.url));

export default readableConfig({
    resolve: {
        alias: {
            '@core': source('core'),
            '@modules': source('modules'),
            '@shared': source('shared')
        }
    },
    test: {
        restoreMocks: true
    }
});
