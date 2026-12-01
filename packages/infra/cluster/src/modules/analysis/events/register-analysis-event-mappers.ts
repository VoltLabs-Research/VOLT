import type { DomainEventBridge, EventMapperSet } from '@shared/events/DomainEventBridge';
import { registerStatusTriple } from '@shared/events/register-status-triple';
import {
    createAnalysisJobCompletionDedupeKey,
    createAnalysisJobCompletionMessage,
    createAnalysisJobProgressMessage,
    createAnalysisJobStatusDedupeKey,
    createAnalysisJobStatusMessage,
    createAnalysisLogChunkMessage,
    createAnalysisProvenanceMessage,
    createAnalysisStageStatusDedupeKey,
    createAnalysisStageStatusMessage,
    createDebugLogChunkMessage
} from '@shared/contracts/channel/reverse-channel-analysis';
import {
    AnalysisCompletedEvent,
    AnalysisFailedEvent,
    AnalysisLogChunkReportedEvent,
    AnalysisProgressReportedEvent,
    AnalysisStageStatusReportedEvent,
    AnalysisStartedEvent,
    AnalysisProvenanceRecordedEvent,
    DebugLogChunkReportedEvent,
    type BaseAnalysisEventData
} from '@modules/analysis/events/analysis-events';

type AnalysisLifecycleStatus = 'started' | 'completed' | 'failed';

export const registerAnalysisEventMappers: EventMapperSet = (bridge: DomainEventBridge): void => {
    registerStatusTriple<BaseAnalysisEventData, AnalysisLifecycleStatus>({
        bridge,
        events: {
            started: AnalysisStartedEvent,
            completed: AnalysisCompletedEvent,
            failed: AnalysisFailedEvent
        },
        buildMessage: (payload, status) => status === 'started'
            ? createAnalysisJobStatusMessage(payload)
            : createAnalysisJobCompletionMessage(payload),
        buildDedupeKey: (payload, status) => status === 'started'
            ? createAnalysisJobStatusDedupeKey(payload)
            : createAnalysisJobCompletionDedupeKey(payload)
    });

    bridge.register(AnalysisLogChunkReportedEvent, (payload) => ({
        kind: 'immediate',
        message: createAnalysisLogChunkMessage(payload)
    }));

    bridge.register(AnalysisStageStatusReportedEvent, (payload) => ({
        kind: 'buffered',
        message: createAnalysisStageStatusMessage(payload),
        options: { dedupeKey: createAnalysisStageStatusDedupeKey(payload) }
    }));

    // Progress is only worth its latest value: sent as it comes, and lost rather than replayed
    // stale while the server is unreachable.
    bridge.register(AnalysisProgressReportedEvent, (payload) => ({
        kind: 'immediate',
        message: createAnalysisJobProgressMessage(payload)
    }));

    bridge.register(DebugLogChunkReportedEvent, (payload) => ({
        kind: 'immediate',
        message: createDebugLogChunkMessage(payload)
    }));

    bridge.register(AnalysisProvenanceRecordedEvent, (payload) => ({
        kind: 'immediate',
        message: createAnalysisProvenanceMessage(payload)
    }));
};
