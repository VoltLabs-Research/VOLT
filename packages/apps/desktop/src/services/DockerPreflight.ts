import Docker from 'dockerode';
import { augmentedPath, dockerPath, resetDockerPath } from '@/services/DockerBinary';
import { probe } from '@/services/ProbeRunner';
import { installRuntime, startRuntime } from '@/services/RuntimeInstaller';

type PreflightReason =
    | 'ok'
    | 'cli-missing'
    | 'compose-missing'
    | 'daemon-down'
    | 'daemon-starting'
    | 'permission-denied'
    | 'unknown'
    | 'install-failed'
    | 'reboot-required'
    | 'relogin-required';

interface PreflightResult{
    ok: boolean;
    reason: PreflightReason;
    platform: NodeJS.Platform;
    message: string;
    remediation: string;
    cta: string;
    docsUrl?: string;
    command?: string;
    cliPath?: string;
    serverVersion?: string;
    composeVersion?: string;
    detail?: string;
}

// The deploy CLI prints only the error's message, so the message carries what to do about it.
const describeFailure = (result: PreflightResult): string => [
    `${result.message}. ${result.remediation}`,
    result.command && `Run: ${result.command}`,
    result.docsUrl && `See: ${result.docsUrl}`,
    result.detail && `Detail: ${result.detail}`
].filter(Boolean).join('\n');

export class PreflightError extends Error{
    constructor(public readonly result: PreflightResult){
        super(describeFailure(result));
        this.name = 'PreflightError';
    }
};

// What ensureDockerReady is about to do on the user's behalf, so the caller can say so before a long wait.
export type PreflightStep = 'install' | 'start';

const PING_TIMEOUT = 5_000;
const SOCKET_TIMEOUT = 8_000;

const withTimeout = <T>(promise: Promise<T>, ms: number): Promise<T> =>
    Promise.race([
        promise,
        new Promise<never>((_, reject) => {
            setTimeout(() => reject(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' })), ms).unref();
        })
    ]);

interface Copy{
    message: string;
    remediation: string;
    cta: string;
    docsUrl?: string;
    command?: string;
}

const DESKTOP_URL = 'https://www.docker.com/products/docker-desktop/';
const ENGINE_URL = 'https://docs.docker.com/engine/install/';
const COMPOSE_URL = 'https://docs.docker.com/compose/install/';

const isLinux = (platform: NodeJS.Platform) => platform === 'linux';

const COPY: Record<PreflightReason, (platform: NodeJS.Platform) => Copy> = {
    'ok': () => ({
        message: 'Docker is ready',
        remediation: '',
        cta: ''
    }),
    'cli-missing': (platform) => ({
        message: 'Docker isn\'t installed',
        remediation: isLinux(platform)
            ? 'Volt runs its services with Docker. Install Docker Engine and the Compose v2 plugin, then run the deploy again.'
            : platform === 'win32'
                ? 'Volt runs its services with Docker. Install Docker Desktop, then run the deploy again. If you just installed it, sign out and back in so Windows picks up the new PATH.'
                : 'Volt runs its services with Docker. Install Docker Desktop, then run the deploy again.',
        cta: 'Install Docker',
        docsUrl: isLinux(platform) ? ENGINE_URL : DESKTOP_URL
    }),
    'compose-missing': (platform) => ({
        message: 'Docker Compose is missing',
        remediation: isLinux(platform)
            ? 'Docker is running, but the Compose v2 plugin isn\'t installed. Install the docker-compose-plugin package, then run the deploy again.'
            : 'Docker is running, but the Compose v2 plugin isn\'t installed. Update Docker Desktop, then run the deploy again.',
        cta: 'Install Compose',
        docsUrl: COMPOSE_URL
    }),
    'daemon-down': (platform) => isLinux(platform)
        ? {
            message: 'Docker isn\'t running',
            remediation: 'Start the Docker service, then run the deploy again.',
            cta: 'Re-check',
            command: 'sudo systemctl start docker'
        }
        : {
            message: 'Docker isn\'t running',
            remediation: 'Open Docker and wait for it to finish starting, then run the deploy again.',
            cta: 'Re-check'
        },
    'daemon-starting': () => ({
        message: 'Docker is still starting',
        remediation: 'Docker did not finish starting in time. Wait until it is up, then run the deploy again.',
        cta: 'Re-check'
    }),
    'permission-denied': (platform) => isLinux(platform)
        ? {
            message: 'Docker permission denied',
            remediation: 'Your user can\'t access the Docker socket. Add yourself to the docker group, then log out and back in. Group changes only apply to a new session.',
            cta: 'Re-check',
            command: 'sudo usermod -aG docker $USER'
        }
        : {
            message: 'Docker permission denied',
            remediation: 'Volt isn\'t allowed to connect to Docker. Restart Docker, then run the deploy again.',
            cta: 'Re-check'
        },
    'unknown': () => ({
        message: 'Couldn\'t verify Docker',
        remediation: 'Volt couldn\'t determine Docker\'s status. Make sure Docker is running, then run the deploy again.',
        cta: 'Re-check'
    }),
    'install-failed': (platform) => ({
        message: 'Couldn\'t install Docker automatically',
        remediation: isLinux(platform)
            ? 'Volt tried to install Docker with your package manager and it did not complete. Install Docker Engine and the Compose v2 plugin manually, then run the deploy again.'
            : platform === 'win32'
                ? 'Volt tried to install Docker Desktop with winget and it did not complete. Install it manually, then run the deploy again.'
                : 'Volt tried to install Docker Desktop with Homebrew and it did not complete. Install it manually, then run the deploy again.',
        cta: 'Install Docker',
        docsUrl: isLinux(platform) ? ENGINE_URL : DESKTOP_URL
    }),
    'reboot-required': () => ({
        message: 'Restart to finish installing Docker',
        remediation: 'Docker Desktop is installed but Windows needs a restart to finish enabling WSL2. Restart, then run the deploy again.',
        cta: 'Re-check'
    }),
    'relogin-required': () => ({
        message: 'Sign out to finish setting up Docker',
        remediation: 'Docker is installed and running, and your user was added to the docker group. Group membership only applies to a new session, so sign out and back in, then run the deploy again.',
        cta: 'Re-check'
    })
};

const result = (reason: PreflightReason, extra: {
    platform: NodeJS.Platform;
    cliPath?: string;
    serverVersion?: string;
    composeVersion?: string;
    detail?: string;
}): PreflightResult => {
    const copy = COPY[reason](extra.platform);
    return {
        ok: reason === 'ok',
        reason,
        platform: extra.platform,
        message: copy.message,
        remediation: copy.remediation,
        cta: copy.cta,
        docsUrl: copy.docsUrl,
        command: copy.command,
        cliPath: extra.cliPath,
        serverVersion: extra.serverVersion,
        composeVersion: extra.composeVersion,
        detail: extra.detail
    };
};

const classifyViaCli = async (cliPath: string, platform: NodeJS.Platform): Promise<PreflightResult> => {
    const info = await probe(cliPath, ['info'], { env: { PATH: augmentedPath() } });
    if(info.errno === 'ETIMEDOUT') return result('daemon-starting', {
        platform,
        cliPath
    });
    if(info.code === 0) return result('unknown', {
        platform,
        cliPath
    });

    const text = `${info.stderr}\n${info.stdout}`.toLowerCase();
    if(/permission denied/.test(text)) return result('permission-denied', {
        platform,
        cliPath
    });
    if(/cannot connect to the docker daemon|is the docker daemon running|no such file or directory|connection refused|the system cannot find the file specified/.test(text)){
        return result('daemon-down', {
            platform,
            cliPath
        });
    }
    return result('unknown', {
        platform,
        cliPath,
        detail: info.stderr.trim()
    });
};

const dockerPreflight = async (): Promise<PreflightResult> => {
    const platform = process.platform;

    const cliPath = await dockerPath();
    if(!cliPath) return result('cli-missing', { platform });

    let serverVersion: string | undefined;
    try{
        const docker = new Docker({ timeout: SOCKET_TIMEOUT });
        await withTimeout(docker.ping(), PING_TIMEOUT);
        const version = await withTimeout(docker.version(), PING_TIMEOUT) as { Version?: string };
        serverVersion = version.Version;
    }catch(err){
        const code = (err as NodeJS.ErrnoException).code;
        if(code === 'EACCES') return result('permission-denied', {
            platform,
            cliPath
        });
        if(code === 'ETIMEDOUT') return result('daemon-starting', {
            platform,
            cliPath
        });
        if(code === 'ENOENT' || code === 'ECONNREFUSED') return result('daemon-down', {
            platform,
            cliPath
        });
        return classifyViaCli(cliPath, platform);
    }

    const compose = await probe(cliPath, ['compose', 'version', '--short'], {
        env: { PATH: augmentedPath() }
    });
    if(compose.code !== 0) return result('compose-missing', {
        platform,
        cliPath,
        serverVersion
    });

    return result('ok', {
        platform,
        cliPath,
        serverVersion,
        composeVersion: compose.stdout.trim()
    });
};

const READY_TIMEOUT_MS = 180_000;
const READY_POLL_MS = 2_000;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => {
    setTimeout(resolve, ms).unref();
});

const waitUntilReady = async (): Promise<PreflightResult> => {
    const deadline = Date.now() + READY_TIMEOUT_MS;
    let last = await dockerPreflight();

    while(!last.ok && Date.now() < deadline){
        if(last.reason === 'permission-denied' || last.reason === 'compose-missing') return last;

        await sleep(READY_POLL_MS);
        resetDockerPath();
        last = await dockerPreflight();
    }

    return last;
};

export const ensureDockerReady = async (onStep?: (step: PreflightStep) => void): Promise<PreflightResult> => {
    const platform = process.platform;

    let status = await dockerPreflight();
    if(status.ok) return status;

    if(status.reason === 'daemon-down' || status.reason === 'daemon-starting'){
        onStep?.('start');
        await startRuntime();

        status = await waitUntilReady();
        if(status.ok) return status;
    }

    if(status.reason === 'cli-missing'){
        onStep?.('install');
        const install = await installRuntime();
        resetDockerPath();

        if(!install.ok){
            return result('install-failed', {
                platform,
                detail: install.detail
            });
        }

        onStep?.('start');
        await startRuntime();

        status = await waitUntilReady();
        if(status.ok) return status;

        if(status.reason === 'cli-missing' && platform === 'win32'){
            return result('reboot-required', { platform });
        }

        if(status.reason === 'permission-denied' && platform === 'linux'){
            return result('relogin-required', { platform });
        }
    }

    return status;
};
