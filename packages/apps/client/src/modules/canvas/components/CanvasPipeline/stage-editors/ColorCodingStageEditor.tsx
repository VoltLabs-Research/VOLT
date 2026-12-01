import { useState } from 'react';
import { Button } from '@heroui/react';
import FormField from '@/shared/ui/components/FormField';
import StageEditorLayout from '../StageEditorLayout';
import GradientPreview from '../../GradientPreview';
import useStageConfig from '@/modules/canvas/hooks/use-stage-config';
import usePropertySelector from '@/modules/trajectory/hooks/particle-filter/use-property-selector';
import { colorCodingCopy } from '@/modules/trajectory/i18n/errors';
import { canvasRoute } from '@/modules/canvas/api/access/use-canvas-access-store';
import { fetchQuery } from '@pollium/readable-react/query/useQuery';
import { useMutation } from '@pollium/readable-react/query/useMutation';
import { trajectoryRoutes } from '@volt/contracts/modules/trajectory/routes';
import { COLORMAP_NAMES } from '@/modules/fractal/services/colormaps';
import { parseNumericInput } from '@/modules/canvas/utils/parse-numeric-input';
import { showPromise } from '@/shared/ui/hooks/toast';
import { createPromiseToastOptions } from '@/shared/ui/utils/toast-options';
import { useEditorStore } from '@/modules/canvas/store/editor';
import usePipelineAnalysis from '@/modules/canvas/hooks/use-pipeline-analysis';
import { hideAppliedScene } from '@/modules/canvas/utils/stage-scenes';
import type { ColorCodingStageConfig } from '@/modules/canvas/store/canvas-pipeline';
import type { ColorCodingScene } from '@/modules/fractal/contracts/scene';

interface ColorCodingStageEditorProps {
    stageId: string;
    trajectoryId?: string;
    // The stage's pipeline in the store; defaults to the trajectory's draft.
    pipelineKey?: string;
    currentTimestep?: number;
    canMutateCanvas?: boolean;
}

const GRADIENT_OPTIONS = COLORMAP_NAMES.map((name) => ({
    value: name,
    title: name
}));

const BAKE_TOAST = {
    ...createPromiseToastOptions({
        loading: 'Baking color-coded model…',
        success: 'Color-coded model baked',
        error: 'Failed to bake color-coded model'
    }),
    copy: colorCodingCopy
};

const ColorCodingStageEditor = ({
    stageId,
    trajectoryId,
    pipelineKey = trajectoryId,
    currentTimestep,
    canMutateCanvas
}: ColorCodingStageEditorProps) => {
    const { config, patch } = useStageConfig<ColorCodingStageConfig>(stageId, pipelineKey);
    const setActiveScene = useEditorStore((s) => s.setActiveScene);
    // The model is baked on the cluster, which can take longer than a request usually may.
    const bakeModel = useMutation(trajectoryRoutes.colorCodingCreate);
    // The analysis every stage of this pipeline reads, Expression Select's included.
    const { analysisId } = usePipelineAnalysis({
        trajectoryId,
        pipelineKey
    });

    const gradient = config?.gradient ?? 'Viridis';
    const manualRange = config?.manualRange;

    const {
        property,
        propertyValue,
        propertyType,
        propertyOptions,
        exposureId: selectedExposureId,
        handlePropertyChange,
        isLoading
    } = usePropertySelector({
        trajectoryId,
        analysisId,
        timestep: currentTimestep,
        saved: config
    });
    const exposureId = selectedExposureId ?? undefined;

    const [minInput, setMinInput] = useState(() => (manualRange ? String(manualRange.min) : ''));
    const [maxInput, setMaxInput] = useState(() => (manualRange ? String(manualRange.max) : ''));
    const [isApplying, setIsApplying] = useState(false);

    // The legend reads the range the next bake takes when the user typed one, else the one the
    // shown model was baked with; before either there are no values to put on it.
    const typedMin = parseNumericInput(minInput);
    const typedMax = parseNumericInput(maxInput);
    const bakedScene = config?.appliedScene?.scene;
    const legendRange = typedMin !== null && typedMax !== null
        ? { start: typedMin, end: typedMax }
        : bakedScene && bakedScene.property === property && bakedScene.gradient === gradient
            ? { start: Number(bakedScene.startValue), end: Number(bakedScene.endValue) }
            : undefined;

    const canApply = Boolean(
        canMutateCanvas
        && trajectoryId
        && currentTimestep !== undefined
        && property
        && !isApplying
    );

    const handleApply = async () => {
        if (!trajectoryId || currentTimestep === undefined || !property) return;

        setIsApplying(true);
        try {
            let startValue: number;
            let endValue: number;
            const manualMin = parseNumericInput(minInput);
            const manualMax = parseNumericInput(maxInput);
            if (manualMin !== null && manualMax !== null) {
                startValue = manualMin;
                endValue = manualMax;
            } else {
                const stats = await fetchQuery(
                    canvasRoute(trajectoryRoutes.colorCodingStats, trajectoryRoutes.canvasColorCodingStats),
                    {
                        path: { trajectoryId },
                        query: {
                            timestep: currentTimestep,
                            property,
                            type: exposureId ? 'modifier' : 'base',
                            ...(analysisId ? { analysisId } : {}),
                            ...(exposureId ? { exposureId } : {})
                        }
                    }
                );
                startValue = stats.min;
                endValue = stats.max;
            }

            await showPromise(
                bakeModel.run({
                    path: { trajectoryId },
                    body: {
                        property,
                        startValue,
                        endValue,
                        gradient,
                        timestep: String(currentTimestep),
                        ...(analysisId ? { analysisId } : {}),
                        ...(exposureId ? { exposureId } : {})
                    },
                    timeoutMs: 0
                }),
                BAKE_TOAST
            );

            const scene: ColorCodingScene = {
                analysisId,
                endValue: String(endValue),
                exposureId: exposureId ?? '',
                gradient,
                property,
                source: 'color-coding',
                startValue: String(startValue),
                sceneType: 'color-coding'
            };
            // The model this stage baked before gives way to the new one.
            hideAppliedScene(config);
            setActiveScene(scene);

            window.dispatchEvent(new CustomEvent('canvas:scene-artifacts:changed', {
                detail: {
                    trajectoryId,
                    source: 'color-coding',
                    timestep: currentTimestep
                }
            }));

            patch({
                property,
                propertyValue,
                propertyType,
                exposureId,
                // Only a range the user typed is theirs to keep; an automatic one is the property's.
                manualRange: manualMin !== null && manualMax !== null
                    ? {
                        min: manualMin,
                        max: manualMax
                    }
                    : undefined,
                appliedScene: {
                    timestep: currentTimestep,
                    scene
                }
            });
        } catch {
        } finally {
            setIsApplying(false);
        }
    };

    return (
        <StageEditorLayout
            footer={(
                <Button
                    variant='primary'
                    size='sm'
                    fullWidth
                    isPending={isApplying}
                    onPress={() => { void handleApply(); }}
                    isDisabled={!canApply || isLoading}
                    className='text-xs'
                >
                    Apply (bake)
                </Button>
            )}
        >
            <FormField
                name='color-coding-property'
                fieldType='select'
                label='Property'
                value={propertyValue}
                onChange={(value) => {
                    // A typed range belongs to the property it was typed for.
                    setMinInput('');
                    setMaxInput('');
                    handlePropertyChange(String(value));
                }}
                options={propertyOptions}
                variant='canvas'
            />

            {propertyType === 'string' ? (
                <span className='text-xs text-muted'>
                    Categorical property — baked with a discrete palette.
                </span>
            ) : (
                <>
                    <FormField
                        name='color-coding-gradient'
                        fieldType='select'
                        label='Color Gradient'
                        value={gradient}
                        onChange={(value) => patch({ gradient: String(value) })}
                        options={GRADIENT_OPTIONS}
                        variant='canvas'
                    />

                    <GradientPreview gradient={gradient} range={legendRange} />

                    <span className='text-xs text-muted'>
                        Range (leave blank to auto-compute on the cluster)
                    </span>
                    <FormField
                        name='color-coding-min'
                        fieldType='input'
                        label='Start value'
                        value={minInput}
                        onChange={(value) => setMinInput(String(value))}
                        inputProps={{ inputMode: 'decimal' }}
                        variant='canvas'
                    />
                    <FormField
                        name='color-coding-max'
                        fieldType='input'
                        label='End value'
                        value={maxInput}
                        onChange={(value) => setMaxInput(String(value))}
                        inputProps={{ inputMode: 'decimal' }}
                        variant='canvas'
                    />
                </>
            )}
        </StageEditorLayout>
    );
};

export default ColorCodingStageEditor;
