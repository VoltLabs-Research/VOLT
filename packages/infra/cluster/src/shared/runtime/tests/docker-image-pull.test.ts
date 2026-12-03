import { describe, expect, test, vi } from 'vitest';
import { ensureDockerImage } from '@shared/runtime/docker-image-pull';
import type Docker from 'dockerode';

interface FakeRegistry {
    // What the host holds, or null when it holds nothing under the name.
    held: { Id: string; RepoDigests: string[] } | null;
    // The digest the registry names for the tag, or an error when it cannot be reached.
    remote: string | Error;
    // What a pull leaves on the host, or an error when the pull fails.
    pulled?: { Id: string; RepoDigests: string[] } | Error;
}

const fakeDocker = (registry: FakeRegistry) => {
    const pulls = vi.fn();
    const docker = {
        getImage: () => ({
            inspect: async () => {
                if (!registry.held) {
                    throw new Error('(HTTP code 404) no such image');
                }
                return registry.held;
            },
            distribution: async () => {
                if (registry.remote instanceof Error) {
                    throw registry.remote;
                }
                return { Descriptor: { digest: registry.remote } };
            }
        }),
        pull: (image: string, callback: (error: Error | null, output?: NodeJS.ReadableStream) => void) => {
            pulls(image);
            if (registry.pulled instanceof Error) {
                callback(registry.pulled);
                return;
            }
            registry.held = registry.pulled ?? null;
            callback(null, {} as NodeJS.ReadableStream);
        },
        modem: {
            followProgress: (_stream: unknown, done: (error: Error | null) => void) => done(null)
        }
    } as unknown as Docker;
    return {
 docker, pulls 
};
};

const OLD = {
 Id: 'sha256:old', RepoDigests: ['example/jupyter@sha256:aaa'] 
};
const NEW = {
 Id: 'sha256:new', RepoDigests: ['example/jupyter@sha256:bbb'] 
};

// Each test names its own image: the daemon asks the registry about a name once per interval.
describe('ensureDockerImage', () => {
    test('a pull that fails answers its code, not the registry\'s words', async () => {
        const { docker } = fakeDocker({
            held: null,
            remote: 'sha256:bbb',
            pulled: new Error('(HTTP code 500) server error - dial tcp: connection refused')
        });

        await expect(ensureDockerImage(docker, 'example/missing:main')).rejects.toThrow('DaemonDocker::ImagePullFailed');
    });

    test('an image the registry still names is reused', async () => {
        const { docker, pulls } = fakeDocker({
 held: OLD, remote: 'sha256:aaa' 
});

        await expect(ensureDockerImage(docker, 'example/current:main')).resolves.toBe('sha256:old');
        expect(pulls).not.toHaveBeenCalled();
    });

    test('a tag the registry moved to a new build is pulled again', async () => {
        const { docker, pulls } = fakeDocker({
 held: OLD, remote: 'sha256:bbb', pulled: NEW 
});

        await expect(ensureDockerImage(docker, 'example/moved:main')).resolves.toBe('sha256:new');
        expect(pulls).toHaveBeenCalledOnce();
    });

    test('an image held is kept when the registry cannot be reached', async () => {
        const { docker, pulls } = fakeDocker({
 held: OLD, remote: new Error('connect ETIMEDOUT') 
});

        await expect(ensureDockerImage(docker, 'example/offline:main')).resolves.toBe('sha256:old');
        expect(pulls).not.toHaveBeenCalled();
    });

    test('an image held is kept when its newer build fails to pull', async () => {
        const { docker } = fakeDocker({
 held: OLD, remote: 'sha256:bbb', pulled: new Error('denied') 
});

        await expect(ensureDockerImage(docker, 'example/unpullable:main')).resolves.toBe('sha256:old');
    });

    test('an image pinned by digest or built on this host is never compared', async () => {
        const pinned = fakeDocker({
 held: OLD, remote: 'sha256:bbb' 
});
        await expect(ensureDockerImage(pinned.docker, 'example/jupyter@sha256:aaa')).resolves.toBe('sha256:old');
        expect(pinned.pulls).not.toHaveBeenCalled();

        const local = fakeDocker({
 held: {
 Id: 'sha256:local', RepoDigests: [] 
}, remote: 'sha256:bbb' 
});
        await expect(ensureDockerImage(local.docker, 'example/local:dev')).resolves.toBe('sha256:local');
        expect(local.pulls).not.toHaveBeenCalled();
    });

    test('the registry is asked about an image once per interval', async () => {
        const registry: FakeRegistry = {
 held: OLD, remote: 'sha256:aaa' 
};
        const { docker, pulls } = fakeDocker(registry);
        await ensureDockerImage(docker, 'example/throttled:main');

        registry.remote = 'sha256:bbb';
        registry.pulled = NEW;
        await expect(ensureDockerImage(docker, 'example/throttled:main')).resolves.toBe('sha256:old');
        expect(pulls).not.toHaveBeenCalled();
    });
});
