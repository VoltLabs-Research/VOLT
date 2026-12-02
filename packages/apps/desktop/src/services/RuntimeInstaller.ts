import { spawn } from 'node:child_process';
import { access, constants } from 'node:fs/promises';
import { join } from 'node:path';
import { deployLog } from '@/services/EventBus';
import { probe } from '@/services/ProbeRunner';
import { run } from '@/services/ProcessRunner';
import { augmentedPath, findOnPath, programFilesRoots } from '@/services/DockerBinary';

interface InstallAttempt{
    ok: boolean;
    detail?: string;
}

const log = (line: string): void => deployLog('stdout', `[runtime] ${line}`);

const logError = (line: string): void => deployLog('stderr', `[runtime] ${line}`);

const exists = async (path: string): Promise<boolean> => {
    try{
        await access(path, constants.F_OK);
        return true;
    }catch{
        return false;
    }
};

const hasCommand = async (name: string): Promise<boolean> => await findOnPath(name) !== null;

const IDLE_TIMEOUT_MS = 180_000;

const runLogged = async (bin: string, args: string[], timeoutMs?: number): Promise<boolean> => {
    log(`$ ${bin} ${args.join(' ')}`);
    try{
        await run(bin, args, {
            env: { PATH: augmentedPath() },
            onStdout: (line) => line.trim() && log(line),
            onStderr: (line) => line.trim() && logError(line),
            timeoutMs,
            idleTimeoutMs: IDLE_TIMEOUT_MS
        });
        return true;
    }catch(err){
        logError(err instanceof Error ? err.message : String(err));
        return false;
    }
};

const launchDetached = (bin: string, args: string[]): void => {
    try{
        log(`$ ${bin} ${args.join(' ')}`);
        const child = spawn(bin, args, {
            detached: true,
            stdio: 'ignore',
            shell: false
        });
        child.unref();
    }catch(err){
        logError(err instanceof Error ? err.message : String(err));
    }
};

const startOnWindows = async (): Promise<void> => {
    for(const root of programFilesRoots()){
        const candidate = join(root, 'Docker', 'Docker', 'Docker Desktop.exe');
        if(!await exists(candidate)) continue;
        launchDetached(candidate, []);
        return;
    }
    logError('Docker Desktop executable not found');
};

const startOnLinux = async (): Promise<void> => {
    if(!await hasCommand('systemctl')){
        logError('systemctl not available');
        return;
    }
    if(await runLogged('systemctl', ['--user', 'start', 'docker'], 30_000)) return;

    if(await hasCommand('pkexec')){
        await runLogged('pkexec', ['systemctl', 'start', 'docker'], 120_000);
        return;
    }
    logError('Starting the system Docker service needs elevation and pkexec is unavailable');
};

// Whether it worked shows in the preflight that follows, so a failure is only logged.
export const startRuntime = async (): Promise<void> => {
    if(process.platform === 'darwin'){
        await runLogged('/usr/bin/open', ['-a', 'Docker'], 30_000);
        return;
    }
    if(process.platform === 'win32') return startOnWindows();
    return startOnLinux();
};

const installOnWindows = async (): Promise<InstallAttempt> => {
    if(!await hasCommand('winget')){
        return {
            ok: false,
            detail: 'winget is not available on this version of Windows'
        };
    }

    const version = await probe('winget', ['--version'], {
        env: { PATH: augmentedPath() },
        timeoutMs: 15_000
    });
    if(version.code !== 0){
        return {
            ok: false,
            detail: version.errno === 'ETIMEDOUT'
                ? 'winget is present but did not respond, so it cannot be used to install Docker'
                : `winget is present but not usable (${version.stderr.trim() || `exit ${version.code}`})`
        };
    }
    log(`winget ${version.stdout.trim()}`);

    log('installing Docker Desktop with winget; Windows will ask for permission');
    const ok = await runLogged('winget', [
        'install',
        '--id', 'Docker.DockerDesktop',
        '--exact',
        '--source', 'winget',
        '--accept-package-agreements',
        '--accept-source-agreements',
        '--disable-interactivity',
        '--silent'
    ], 20 * 60_000);

    return {
        ok,
        detail: ok ? 'Docker Desktop may need a reboot to finish enabling WSL2' : undefined
    };
};

const installOnDarwin = async (): Promise<InstallAttempt> => {
    if(!await hasCommand('brew')){
        return {
            ok: false,
            detail: 'Homebrew is not installed'
        };
    }

    log('installing Docker Desktop with Homebrew; macOS will ask for your password');
    return { ok: await runLogged('brew', ['install', '--cask', 'docker'], 30 * 60_000) };
};

const LINUX_PACKAGE_MANAGERS: ReadonlyArray<{ bin: string; args: string[] }> = [
    {
        bin: 'apt-get',
        args: ['install', '-y', 'docker.io', 'docker-compose-v2']
    },
    {
        bin: 'dnf',
        args: ['install', '-y', 'moby-engine', 'docker-compose']
    },
    {
        bin: 'pacman',
        args: ['-S', '--noconfirm', 'docker', 'docker-compose']
    },
    {
        bin: 'zypper',
        args: ['--non-interactive', 'install', 'docker', 'docker-compose']
    }
];

const installOnLinux = async (): Promise<InstallAttempt> => {
    if(!await hasCommand('pkexec')){
        return {
            ok: false,
            detail: 'pkexec is unavailable, so the installer cannot request elevation'
        };
    }

    for(const manager of LINUX_PACKAGE_MANAGERS){
        if(!await hasCommand(manager.bin)) continue;

        log(`installing Docker with ${manager.bin}; your desktop will ask for permission`);
        if(!await runLogged('pkexec', [manager.bin, ...manager.args], 30 * 60_000)) return { ok: false };

        await runLogged('pkexec', ['systemctl', 'enable', '--now', 'docker'], 120_000);

        const user = process.env['USER'] ?? process.env['LOGNAME'];
        if(user){
            await runLogged('pkexec', ['usermod', '-aG', 'docker', user], 60_000);
        }

        return { ok: true };
    }

    return {
        ok: false,
        detail: 'No supported package manager found (apt-get, dnf, pacman, zypper)'
    };
};

export const installRuntime = (): Promise<InstallAttempt> => {
    if(process.platform === 'darwin') return installOnDarwin();
    if(process.platform === 'win32') return installOnWindows();
    return installOnLinux();
};
