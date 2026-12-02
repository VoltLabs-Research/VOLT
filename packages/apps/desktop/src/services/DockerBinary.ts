import { access, constants } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import os from 'node:os';
import { probe } from '@/services/ProbeRunner';

// Where Windows installs Docker Desktop.
export const programFilesRoots = (): string[] =>
    [process.env['ProgramW6432'], process.env['ProgramFiles'], 'C:\\Program Files']
        .filter((root): root is string => Boolean(root));

const candidates = (): string[] => {
    const home = os.homedir();

    if(process.platform === 'darwin'){
        return [
            '/opt/homebrew/bin/docker',
            '/usr/local/bin/docker',
            join(home, '.docker', 'bin', 'docker'),
            '/usr/bin/docker'
        ];
    }

    if(process.platform === 'win32'){
        return programFilesRoots().map((root) => join(root, 'Docker', 'Docker', 'resources', 'bin', 'docker.exe'));
    }

    return [
        '/usr/bin/docker',
        '/usr/local/bin/docker',
        join(home, '.docker', 'bin', 'docker')
    ];
};

export const augmentedPath = (): string => {
    const dirs = candidates().map((candidate) => dirname(candidate));
    const separator = process.platform === 'win32' ? ';' : ':';
    return [...dirs, process.env['PATH'] ?? ''].join(separator);
};

// The command's path as `which` (`where.exe` on Windows) finds it on the augmented PATH.
export const findOnPath = async (name: string): Promise<string | null> => {
    const [bin, arg] = process.platform === 'win32' ? ['where.exe', `${name}.exe`] : ['which', name];
    const result = await probe(bin, [arg], {
        env: { PATH: augmentedPath() },
        timeoutMs: 4_000
    });
    const hit = result.stdout.split(/\r?\n/).map((line) => line.trim()).find(Boolean);
    return result.code === 0 && hit ? hit : null;
};

let resolved: string | null | undefined;

export const resetDockerPath = (): void => {
    resolved = undefined;
};

export const dockerPath = async (): Promise<string | null> => {
    if(resolved !== undefined) return resolved;

    for(const candidate of candidates()){
        try{
            await access(candidate, constants.X_OK);
            resolved = candidate;
            return candidate;
        }catch{
        }
    }

    resolved = await findOnPath('docker');
    return resolved;
};
