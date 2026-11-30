import { updateData } from '@pollium/readable-react/query/data';
import { analysisRoutes } from '@volt/contracts/modules/analysis/routes';
import { trajectoryRoutes } from '@volt/contracts/modules/trajectory/routes';

import type { PageOf } from '@pollium/readable-contracts/http';
import type { Rollback } from '@pollium/readable-react/query/data';
import type { Analysis } from '@volt/contracts/modules/analysis/domain';
import type {
    AnalysisStageChangedSocketPayload,
    AnalysisStatusChangedSocketPayload
} from '@/modules/socket/events/analysis';

type PatchAnalysisStatusInput = Pick<
    AnalysisStatusChangedSocketPayload,
    'analysisId' | 'status' | 'totalFrames' | 'artifactStatus' | 'expectedArtifacts' | 'stages' | 'childAnalyses'
>;

type PatchAnalysisExecutionInput = Pick<
    AnalysisStageChangedSocketPayload,
    'analysisId' | 'artifactStatus' | 'expectedArtifacts' | 'stages' | 'childAnalyses'
>;

type AnalysisPageUpdate = (page: PageOf<Analysis>) => PageOf<Analysis> | undefined;

// Every remembered page of analyses: the team's listing and the canvas's, by team and by link.
const updateAnalysisPages = (update: AnalysisPageUpdate): Rollback => {
    const rollbacks = [
        updateData(analysisRoutes.listByTeamId, update),
        updateData(trajectoryRoutes.canvasAnalyses, update)
    ];
    return () => rollbacks.forEach((rollback) => rollback());
};

/** Takes an analysis out of every loaded page, and answers how to put it back. */
export const removeAnalysisCaches = (analysisId: string): Rollback => {
    return updateAnalysisPages((page) => {
        const items = page.items.filter((analysis) => analysis._id !== analysisId);
        if (items.length === page.items.length) return undefined;
        return { ...page, items, meta: { ...page.meta, total: Math.max(0, page.meta.total - 1) } };
    });
};

const patchAnalysisCaches = (analysisId: string, patchEntity: (analysis: Analysis) => Analysis): void => {
    updateAnalysisPages((page) => {
        if (!page.items.some((analysis) => analysis._id === analysisId)) return undefined;
        return {
            ...page,
            items: page.items.map((analysis) => analysis._id === analysisId ? patchEntity(analysis) : analysis)
        };
    });
};

const ARTIFACT_STATUS_RANK: Record<string, number> = {
    pending: 0,
    generating: 1,
    uploading: 2,
    ready: 3,
    failed: 3
};

type ArtifactStatus = Analysis['artifactStatus'];

// Socket frames can arrive out of order; an artifact never steps back from ready or failed.
const mergeArtifactStatus = (current: ArtifactStatus, incoming: ArtifactStatus | undefined): ArtifactStatus => {
    if (incoming === undefined) return current;

    const currentRank = ARTIFACT_STATUS_RANK[current] ?? 0;
    const incomingRank = ARTIFACT_STATUS_RANK[incoming] ?? 0;
    return incomingRank >= currentRank ? incoming : current;
};

export const updateAnalysisStatusCaches = (patch: PatchAnalysisStatusInput): void => {
    patchAnalysisCaches(patch.analysisId, (analysis) => ({
        ...analysis,
        status: patch.status,
        totalFrames: patch.totalFrames ?? analysis.totalFrames,
        artifactStatus: mergeArtifactStatus(analysis.artifactStatus, patch.artifactStatus),
        expectedArtifacts: patch.expectedArtifacts ?? analysis.expectedArtifacts,
        stages: patch.stages ?? analysis.stages,
        childAnalyses: patch.childAnalyses ?? analysis.childAnalyses
    }));
};

export const updateAnalysisExecutionCaches = (patch: PatchAnalysisExecutionInput): void => {
    patchAnalysisCaches(patch.analysisId, (analysis) => ({
        ...analysis,
        artifactStatus: mergeArtifactStatus(analysis.artifactStatus, patch.artifactStatus),
        expectedArtifacts: patch.expectedArtifacts ?? analysis.expectedArtifacts,
        stages: patch.stages ?? analysis.stages,
        childAnalyses: patch.childAnalyses ?? analysis.childAnalyses
    }));
};
