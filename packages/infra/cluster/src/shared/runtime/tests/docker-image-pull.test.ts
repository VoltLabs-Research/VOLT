import { describe, expect, test } from 'vitest';
import { ensureDockerImage } from '@shared/runtime/docker-image-pull';
import type Docker from 'dockerode';

// A Docker that has no image and whose registry refuses the pull.
const dockerWithoutRegistry = (): Docker => ({
    getImage: () => ({ inspect: async () => { throw new Error('(HTTP code 404) no such image'); } }),
    pull: (_image: string, callback: (error: Error | null) => void) => {
        callback(new Error('(HTTP code 500) server error - dial tcp: connection refused'));
    }
}) as unknown as Docker;

describe('ensureDockerImage', () => {
    test('a pull that fails answers its code, not the registry\'s words', async () => {
        await expect(ensureDockerImage(dockerWithoutRegistry(), 'example/jupyter:main'))
            .rejects.toThrow('DaemonDocker::ImagePullFailed');
    });

    test('an image already held is not pulled', async () => {
        const docker = {
            getImage: () => ({ inspect: async () => ({}) }),
            pull: () => { throw new Error('pulled'); }
        } as unknown as Docker;

        await expect(ensureDockerImage(docker, 'example/jupyter:main')).resolves.toBeUndefined();
    });
});
