import {
    ParticleFilterSceneCombinator
} from '@/modules/fractal/contracts/scene';

import type { SceneObjectType, ParticleFilterSceneCondition, SceneRenderMetadata } from '@/modules/fractal/contracts/scene';
import type { SceneArtifact } from '@volt/contracts/modules/trajectory/domain';

interface MaybeParticleFilterCondition {
    property?: string;
    operator?: string;
    value?: number | string;
    exposureId?: string;
}

export interface MaybeScene extends MaybeParticleFilterCondition {
    sceneType?: string;
    source?: string;
    analysisId?: string;
    combinator?: string;
    conditions?: MaybeParticleFilterCondition[];
    action?: string;
    startValue?: string;
    endValue?: string;
    gradient?: string;
    style?: unknown;
}

const normalizeParticleFilterConditionSignature = (condition: MaybeParticleFilterCondition): Record<string, unknown> => {
    const normalizedValue = typeof condition.value === 'number'
        ? condition.value
        : String(condition.value ?? '');

    return {
        kind: 'property',
        property: condition.property ?? '',
        operator: condition.operator ?? '',
        value: normalizedValue,
        exposureId: condition.exposureId ?? ''
    };
};

const normalizeParticleFilterSignature = (scene: MaybeScene): string => {
    if (scene.conditions !== undefined && scene.conditions.length > 0) {
        return JSON.stringify({
            combinator: scene.combinator ?? 'AND',
            conditions: scene.conditions.map(normalizeParticleFilterConditionSignature)
        });
    }

    return JSON.stringify({
        combinator: 'AND',
        conditions: [normalizeParticleFilterConditionSignature({
            property: scene.property,
            operator: scene.operator,
            value: scene.value,
            exposureId: scene.exposureId
        })]
    });
};

// What tells two color codings, or two particle filters, apart: the same fields isSameScene
// compares, so a scene's key (getSceneKey) and its identity never disagree.
export const timestepScopedSceneSignature = (scene: MaybeScene): string => (
    scene.source === 'color-coding'
        ? JSON.stringify({
            analysisId: scene.analysisId ?? '',
            exposureId: scene.exposureId ?? '',
            property: scene.property ?? '',
            gradient: scene.gradient ?? '',
            startValue: Number(scene.startValue),
            endValue: Number(scene.endValue)
        })
        : JSON.stringify({
            analysisId: scene.analysisId ?? '',
            action: scene.action ?? 'delete',
            filter: normalizeParticleFilterSignature(scene)
        })
);

const getArtifactAnalysisId = (analysis: SceneArtifact['analysis']): string | undefined => {
    if (!analysis) {
        return undefined;
    }

    if (typeof analysis === 'string') {
        return analysis;
    }

    return analysis._id;
};

export const isSameScene = (left?: MaybeScene | null, right?: MaybeScene | null): boolean => {
    if (!left || !right) return false;

    const isParticleFilterScene = left.source === 'particle-filter' || right.source === 'particle-filter';

    const sameBase = (left.sceneType ?? '') === (right.sceneType ?? '')
        && (left.source ?? '') === (right.source ?? '')
        && (left.analysisId ?? '') === (right.analysisId ?? '')
        && (isParticleFilterScene || (left.exposureId ?? '') === (right.exposureId ?? ''));

    if (!sameBase) return false;

    if (left.source === 'color-coding' || right.source === 'color-coding') {
        return (left.property ?? '') === (right.property ?? '')
            && (left.gradient ?? '') === (right.gradient ?? '')
            && Number(left.startValue) === Number(right.startValue)
            && Number(left.endValue) === Number(right.endValue);
    }

    if (left.source === 'particle-filter' || right.source === 'particle-filter') {
        return (left.action ?? 'delete') === (right.action ?? 'delete')
            && normalizeParticleFilterSignature(left) === normalizeParticleFilterSignature(right);
    }

    return true;
};

export const isTimestepScopedScene = (scene?: MaybeScene | null): boolean => {
    if (!scene) {
        return false;
    }

    return scene.source === 'color-coding'
        || scene.source === 'particle-filter';
};

export const toSceneObjectFromArtifact = (artifact: SceneArtifact): SceneObjectType | null => {
    const analysisId = getArtifactAnalysisId(artifact.analysis);

    if (artifact.sourceType === 'color-coding') {
        if (
            artifact.params.property === undefined
            || artifact.params.gradient === undefined
            || artifact.params.startValue === undefined
            || artifact.params.endValue === undefined
        ) {
            return null;
        }

        return {
            sceneType: 'color-coding',
            source: 'color-coding',
            analysisId,
            exposureId: artifact.params.exposureId ?? '',
            property: artifact.params.property,
            startValue: String(artifact.params.startValue),
            endValue: String(artifact.params.endValue),
            gradient: artifact.params.gradient
        };
    }

    if (artifact.sourceType === 'particle-filter') {
        const rawConditions = artifact.params.conditions;
        const hasCompositeConditions = rawConditions !== undefined && rawConditions.length > 0;

        if (
            (!hasCompositeConditions && artifact.params.property === undefined)
            || (!hasCompositeConditions && artifact.params.operator === undefined)
            || (!hasCompositeConditions && artifact.params.value === undefined)
            || artifact.params.action === undefined
        ) {
            return null;
        }

        const conditions = hasCompositeConditions
            ? rawConditions.map((condition): ParticleFilterSceneCondition => ({
                kind: 'property',
                property: condition.property,
                operator: condition.operator,
                value: condition.value,
                ...(condition.exposureId ? { exposureId: condition.exposureId } : {})
            }))
            : [{
                kind: 'property',
                property: artifact.params.property ?? '',
                operator: artifact.params.operator ?? '',
                value: artifact.params.value ?? '',
                ...(artifact.params.exposureId ? { exposureId: artifact.params.exposureId } : {})
            }] satisfies ParticleFilterSceneCondition[];

        const firstPropertyCondition = conditions[0];

        return {
            sceneType: 'particle-filter',
            source: 'particle-filter',
            analysisId,
            combinator: artifact.params.combinator === ParticleFilterSceneCombinator.Or
                ? ParticleFilterSceneCombinator.Or
                : ParticleFilterSceneCombinator.And,
            conditions,
            exposureId: firstPropertyCondition?.exposureId,
            property: firstPropertyCondition?.property,
            operator: firstPropertyCondition?.operator,
            value: firstPropertyCondition?.value,
            action: artifact.params.action
        };
    }

    return null;
};

export const isSameSceneRenderMetadata = (
    left?: SceneRenderMetadata,
    right?: SceneRenderMetadata
): boolean => {
    return left?.exporter === right?.exporter
        && left?.exportType === right?.exportType
        && left?.defaultLineWidth === right?.defaultLineWidth;
};
