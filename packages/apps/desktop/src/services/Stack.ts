import { run } from '@/services/ProcessRunner';
import { deployLog } from '@/services/EventBus';
import { augmentedPath, dockerPath } from '@/services/DockerBinary';

export interface ComposeOptions{
    composeFile: string;
    overlayFiles?: string[];
    env?: Record<string, string>;
};

// Its output goes to the deploy log, or, given `captured`, into it and nowhere else: there it is
// the answer rather than progress.
const docker = async (args: string[], env: Record<string, string> = {}, captured?: string[]) =>
    run(await dockerPath() ?? 'docker', args, {
        env: {
            ...env,
            PATH: augmentedPath()
        },
        ...(captured ? { onStdout: (line: string) => captured.push(line) } : {
            onStdout: (line: string) => deployLog('stdout', line),
            onStderr: (line: string) => deployLog('stderr', line)
        })
    });

const compose = (options: ComposeOptions, args: string[], profiles: string[], captured?: string[]) => {
    const fileArgs = [options.composeFile, ...(options.overlayFiles ?? [])].flatMap((file) => ['-f', file]);
    const profileArgs = profiles.flatMap((p) => ['--profile', p]);
    return docker(['compose', ...fileArgs, ...profileArgs, ...args], options.env, captured);
};

export const runningServiceId = async (
    options: ComposeOptions,
    service: string,
    profiles: string[] = []
): Promise<string | null> => {
    try{
        const lines: string[] = [];
        await compose(options, ['ps', '-q', '--status', 'running', service], profiles, lines);
        return lines.map((line) => line.trim()).find(Boolean) ?? null;
    }catch{
        return null;
    }
};

export const containerEnvValue = async (containerId: string, key: string): Promise<string | null> => {
    const lines: string[] = [];
    try{
        await docker(['inspect', '-f', '{{range .Config.Env}}{{println .}}{{end}}', containerId], {}, lines);
    }catch{
        return null;
    }

    const prefix = `${key}=`;
    return lines.map((line) => line.trim()).find((line) => line.startsWith(prefix))?.slice(prefix.length) ?? null;
};

export const removeVolumes = (names: string[]) =>
    docker(['volume', 'rm', '-f', ...names], {}, []);

export const composeUp = (options: ComposeOptions, profiles: string[] = [], build = false) =>
    compose(options, ['up', '-d', '--remove-orphans', ...(build ? ['--build'] : [])], profiles);

export const composeDown = (options: ComposeOptions, profiles: string[] = [], volumes = false) =>
    compose(options, ['down', ...(volumes ? ['-v'] : [])], profiles);

export const composePull = async (
    options: ComposeOptions,
    services: string[],
    profiles: string[] = []
): Promise<boolean> => {
    try{
        await compose(options, ['pull', ...services], profiles);
        return true;
    }catch{
        return false;
    }
};
