// Node's `module`: createRequire() for the built-ins that code loads with a require() of its own,
// resolved to the runtime's. Pyodide's pyodide.asm.mjs loads its built-ins so; a Vite build for Node
// creates one too, whose calls scripts/build.mjs turns into require()s it bundles.
import childProcess from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import tty from 'tty';
import url from 'url';
import ws from './ws';

const BUILTINS: Record<string, unknown> = { child_process: childProcess, crypto, fs, path, tty, url, ws };

export const createRequire = (): ((request: string) => unknown) => (request: string) => {
    const name = request.startsWith('node:') ? request.slice('node:'.length) : request;
    if(!(name in BUILTINS)){
        throw Object.assign(new Error(`Cannot find module '${request}'`), { code: 'MODULE_NOT_FOUND' });
    }
    return BUILTINS[name];
};

export default { createRequire };
