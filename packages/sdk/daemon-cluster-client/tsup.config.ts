import { defineConfig } from 'tsup';

export default defineConfig({
    entry: ['src/index.ts'],
    format: ['cjs', 'esm'],
    dts: true,
    splitting: false,
    sourcemap: true,
    clean: true,
    external: ['jose'],
    // The gateway client and its frame codec are bundled in: installing all of Readable (Fastify,
    // TypeORM, the AWS SDK) for a few hundred lines of client would weigh on every daemon host.
    noExternal: ['@pollium/readable', '@pollium/readable-contracts'],
    treeshake: true
});
