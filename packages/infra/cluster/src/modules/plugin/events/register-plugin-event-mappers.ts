import type { DomainEventBridge, EventMapperSet } from '@shared/events/DomainEventBridge';
import { registerStatusTriple } from '@shared/events/register-status-triple';
import {
    createArtifactUploadJobStatusDedupeKey,
    createArtifactUploadJobStatusMessage,
    createSceneArtifactUpsertBatchMessage
} from '@shared/contracts/channel/reverse-channel-plugin';
import {
    ArtifactUploadCompletedEvent,
    ArtifactUploadFailedEvent,
    ArtifactUploadStartedEvent,
    SceneArtifactBatchReportedEvent
} from '@modules/plugin/events/plugin-events';
import type { DaemonJobStatus } from '@volt/contracts/modules/cluster/daemon-events';

export const registerPluginEventMappers: EventMapperSet = (bridge: DomainEventBridge): void => {
    registerStatusTriple<Parameters<typeof createArtifactUploadJobStatusMessage>[0], DaemonJobStatus>({
        bridge,
        events: {
            running: ArtifactUploadStartedEvent,
            completed: ArtifactUploadCompletedEvent,
            failed: ArtifactUploadFailedEvent
        },
        buildMessage: createArtifactUploadJobStatusMessage,
        buildDedupeKey: createArtifactUploadJobStatusDedupeKey
    });

    bridge.register(SceneArtifactBatchReportedEvent, (payload) => ({
        kind: 'buffered',
        message: createSceneArtifactUpsertBatchMessage(payload)
    }));
};
