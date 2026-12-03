import { singleton } from '@shared/utilities/singleton';
import { getConfig } from '@core/config/daemon';
import { createDockerClient } from '@shared/runtime/docker-client';
import { ensureDockerImage } from '@shared/runtime/docker-image-pull';
import { readContainerFile, writeContainerFile } from '@shared/runtime/docker-container-filesystem';
import { TEAM_CLUSTER_ID_LABEL_KEY, VOLT_MANAGED_CONTAINER_LABEL_KEY, VOLT_MANAGED_CONTAINER_LABEL_VALUE } from '@shared/contracts/types/runtime-container';
import type { DaemonConfig } from '@core/config/daemon';
import type { DockerExecOptions } from '@shared/runtime/docker-exec';
import type { CreateContainerRequest } from '@shared/contracts/types/http-container';
import Docker from 'dockerode';

interface DockerContainerFilter {
    label?: string[];
}


export class DockerRuntime {
    private readonly docker: Docker = createDockerClient();
    private readonly tenantLabel: string;

    constructor(
        private readonly config: DaemonConfig
    ) {
        this.tenantLabel = this.config.teamClusterId;
    }

    private mergeTenantFilter(filters?: DockerContainerFilter): DockerContainerFilter {
        const tenantSelector = `${TEAM_CLUSTER_ID_LABEL_KEY}=${this.tenantLabel}`;
        const existingLabels = filters?.label ?? [];
        if (existingLabels.includes(tenantSelector)) {
            return filters ?? { label: [tenantSelector] };
        }
        return {
            ...filters,
            label: [...existingLabels, tenantSelector]
        };
    }

    readonly listContainers = (all: boolean = true, filters?: DockerContainerFilter): Promise<Docker.ContainerInfo[]> => {
        const scopedFilters = this.mergeTenantFilter(filters);
        return this.docker.listContainers({
            all,
            filters: JSON.stringify(scopedFilters)
        });
    };

    readonly getContainer = async (containerId: string): Promise<Docker.ContainerInspectInfo> => {
        const info = await this.docker.getContainer(containerId).inspect();
        const labelValue = info.Config?.Labels?.[TEAM_CLUSTER_ID_LABEL_KEY];
        if (labelValue !== this.tenantLabel) {
            throw new Error(`Container ${containerId} is not owned by this tenant`);
        }
        return info;
    };

    private getPortsFromRequest(input: CreateContainerRequest){
        const exposedPorts: Record<string, Record<string, never>> = {};
        const portBindings: Record<string, { HostPort: string }[]> = {};

        for(const port of input.ports ?? []){
            const key = `${port.private}/tcp`;
            exposedPorts[key] = {};

            if (port.public && port.public > 0) {
                portBindings[key] = [{ HostPort: `${port.public}` }];
            } else if (input.publishUnassignedPorts) {
                portBindings[key] = [{ HostPort: '' }];
            }
        }

        return {
 exposedPorts, portBindings 
};
    }

    // The id of the image `imageName` runs now, pulling it when missing or moved.
    readonly ensureImage = (imageName: string): Promise<string> => ensureDockerImage(this.docker, imageName);

    async createContainer(input: CreateContainerRequest): Promise<Docker.ContainerInspectInfo> {
        const { exposedPorts, portBindings } = this.getPortsFromRequest(input);

        await this.ensureImage(input.image);

        const container = await this.docker.createContainer({
            Image: input.image,
            name: input.name,
            User: input.user,
            Env: (input.env ?? []).map((entry) => `${entry.key}=${entry.value}`),
            Cmd: input.cmd,
            Labels: {
                [VOLT_MANAGED_CONTAINER_LABEL_KEY]: VOLT_MANAGED_CONTAINER_LABEL_VALUE,
                [TEAM_CLUSTER_ID_LABEL_KEY]: this.tenantLabel,
                ...input.labels
            },
            ExposedPorts: exposedPorts,
            HostConfig: {
                Memory: input.memoryInMegabytes * 1024 * 1024,
                NanoCpus: Math.round(input.cpus * 1_000_000_000),
                Binds: input.binds,
                PortBindings: portBindings,
                NetworkMode: input.networkMode
            }
        });


        await container.start();
        const inspectedContainer = await container.inspect();


        return inspectedContainer;
    }

    readonly startContainer = async (containerId: string): Promise<void> => {
        await this.getContainer(containerId);
        await this.docker.getContainer(containerId).start();
    };

    readonly deleteContainer = async (containerId: string): Promise<void> => {
        await this.getContainer(containerId);
        await this.docker.getContainer(containerId).remove({
            force: true,
            v: true
        });
    };

    readonly readContainerFile = async (
        containerId: string,
        filePath: string,
        options?: DockerExecOptions
    ): Promise<string> => {
        await this.getContainer(containerId);
        return readContainerFile(this.docker, containerId, filePath, options);
    };

    readonly writeContainerFile = async (
        containerId: string,
        filePath: string,
        content: string,
        options?: DockerExecOptions
    ): Promise<void> => {
        await this.getContainer(containerId);
        await writeContainerFile(this.docker, containerId, filePath, content, options);
    };

    async removeComposeProject(composeProjectName: string): Promise<void> {
        const projectFilter = {
            label: [`com.docker.compose.project=${composeProjectName}`]
        };
        const containers = await this.docker.listContainers({
            all: true,
            filters: JSON.stringify(projectFilter)
        });
        const volumes = await this.docker.listVolumes({
            filters: projectFilter
        });
        const networks = await this.docker.listNetworks({
            filters: JSON.stringify(projectFilter)
        });

        for (const containerInfo of containers) {
            await this.docker.getContainer(containerInfo.Id).remove({
                force: true,
                v: true
            });
        }

        for (const volumeInfo of volumes.Volumes) {
            await this.docker.getVolume(volumeInfo.Name).remove({ force: true });
        }

        for (const networkInfo of networks) {
            await this.docker.getNetwork(networkInfo.Id).remove();
        }
    }
}

export const getDockerRuntime = singleton((): DockerRuntime => new DockerRuntime(getConfig()));
