import { errorMessage } from '@shared/utilities/error-message';
import { logger } from '@shared/logger';
import { DaemonDockerErrors } from '@volt/contracts/modules/cluster/daemon-errors';
import type Docker from 'dockerode';

interface DockerImagePullProgressEvent {
    status: string;
    id?: string;
    progress?: string;
}

const openImagePullStream = (docker: Docker, imageName: string): Promise<NodeJS.ReadableStream> => (
    new Promise<NodeJS.ReadableStream>((resolve, reject) => {
        docker.pull(imageName, (error: Error | null, output?: NodeJS.ReadableStream) => {
            if (error) {
                reject(error);
                return;
            }

            if (!output) {
                reject(new Error(`Docker pull returned no stream for ${imageName}`));
                return;
            }

            resolve(output);
        });
    })
);

const drainImagePullStream = (
    docker: Docker,
    imageName: string,
    stream: NodeJS.ReadableStream
): Promise<void> => {
    let lastStatus = '';

    return new Promise<void>((resolve, reject) => {
        docker.modem.followProgress(stream, (error) => {
            if (error) {
                reject(error);
                return;
            }

            resolve();
        }, (event: DockerImagePullProgressEvent) => {
            const status = event.status;
            if (!status || status === lastStatus) {
                return;
            }

            lastStatus = status;
            logger.info(`Docker image pull progress for imageName=${imageName}: status=${status}, id=${event.id ?? 'none'}, progress=${event.progress ?? 'none'}`);
        });
    });
};

// A tag such as :main moves to each new build, so an image held under it is reused only while the
// registry still names the same build. The registry is asked at most this often per image, and an
// image held is kept when it cannot be reached, so a daemon offline still starts its containers.
const FRESHNESS_CHECK_INTERVAL_MS = 10 * 60 * 1000;
const lastFreshnessCheck = new Map<string, number>();

const pullImage = async (docker: Docker, imageName: string): Promise<void> => {
    const pullStartedAt = Date.now();
    logger.info(`Provisioning Docker image from registry for imageName=${imageName}`);
    const stream = await openImagePullStream(docker, imageName);
    await drainImagePullStream(docker, imageName, stream);
    logger.info(`Docker image pull completed for imageName=${imageName}, durationMs=${Date.now() - pullStartedAt}`);
};

const isStale = async (docker: Docker, imageName: string, held: Docker.ImageInspectInfo): Promise<boolean> => {
    // Pinned by digest, or built on this host and never pulled: there is nothing newer to fetch.
    if (imageName.includes('@sha256:') || !held.RepoDigests?.length) {
        return false;
    }
    const checkedAt = lastFreshnessCheck.get(imageName);
    if (checkedAt !== undefined && Date.now() - checkedAt < FRESHNESS_CHECK_INTERVAL_MS) {
        return false;
    }
    lastFreshnessCheck.set(imageName, Date.now());

    try {
        const { Descriptor } = await docker.getImage(imageName).distribution();
        return !held.RepoDigests.some((digest) => digest.endsWith(`@${Descriptor.digest}`));
    } catch (error) {
        logger.warn(`Could not ask the registry for the current imageName=${imageName}; keeping the one held: ${errorMessage(error)}`);
        return false;
    }
};

// The image to run under `imageName`, pulled when it is missing or the registry has moved its tag;
// answers its id, so a caller can tell a container made from an older build.
export const ensureDockerImage = async (
    docker: Docker,
    imageName: string
): Promise<string> => {
    let held: Docker.ImageInspectInfo | null = null;
    try {
        held = await docker.getImage(imageName).inspect();
    } catch (error) {
        logger.info(`Docker image not available locally; provisioning required for imageName=${imageName}, error=${errorMessage(error)}`);
    }

    if (held && !(await isStale(docker, imageName, held))) {
        return held.Id;
    }

    try {
        await pullImage(docker, imageName);
    } catch (error) {
        logger.error(`Docker image pull failed for imageName=${imageName}: ${errorMessage(error)}`);
        if (held) {
            return held.Id;
        }
        throw DaemonDockerErrors.ImagePullFailed();
    }
    return (await docker.getImage(imageName).inspect()).Id;
};
