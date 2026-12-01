import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

// The package's static folder, seen from this file when run from source (src/core/config) or from
// the build (dist/server.js), unless STATIC_ROOT names one.
const STATIC_CANDIDATES = [
    process.env.STATIC_ROOT,
    path.resolve(here, '../../../static'),
    path.resolve(here, '../static'),
    path.resolve(process.cwd(), 'static')
].filter((candidate): candidate is string => Boolean(candidate));

export const STATIC_ROOT = STATIC_CANDIDATES.find((candidate) => existsSync(candidate))
    ?? STATIC_CANDIDATES[0];
