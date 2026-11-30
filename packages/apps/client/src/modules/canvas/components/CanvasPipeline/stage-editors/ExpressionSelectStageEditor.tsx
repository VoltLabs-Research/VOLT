import useStageConfig from '@/modules/canvas/hooks/use-stage-config';
import useExpressionSelect from './use-expression-select';
import useExpressionFrameAtoms from '@/modules/canvas/hooks/use-expression-frame-atoms';
import useExpressionFrameVariables from '@/modules/canvas/hooks/use-expression-frame-variables';
import StageEditorLayout from '../StageEditorLayout';
import {
    Button,
    ColorArea,
    ColorField,
    ColorPicker,
    ColorSlider,
    ColorSwatch,
    ToggleButton,
    ToggleButtonGroup,
    cn
} from '@heroui/react';
import { useDeferredValue, useLayoutEffect, useRef, useState } from 'react';
import {
    DEFAULT_EXPRESSION_SELECT_COLOR,
    type ExpressionSelectAction,
    type ExpressionSelectStageConfig
} from '@/modules/canvas/store/canvas-pipeline';

interface ExpressionSelectStageEditorProps {
    stageId: string;
    trajectoryId?: string;
    // The stage's pipeline in the store; defaults to the trajectory's draft.
    pipelineKey?: string;
    currentTimestep?: number;
    onSave?: () => void;
}

const ACTION_OPTIONS: { value: ExpressionSelectAction; label: string }[] = [
    { value: 'color', label: 'Color' },
    { value: 'delete', label: 'Delete' }
];

const isExpressionSelectAction = (value: string): value is ExpressionSelectAction =>
    ACTION_OPTIONS.some((option) => option.value === value);

const ExpressionSelectStageEditor = ({
    stageId,
    trajectoryId,
    pipelineKey = trajectoryId,
    currentTimestep,
    onSave
}: ExpressionSelectStageEditorProps) => {
    const { config, patch } = useStageConfig<ExpressionSelectStageConfig>(stageId, pipelineKey);

    const action = config?.action ?? 'color';
    const color = config?.color ?? DEFAULT_EXPRESSION_SELECT_COLOR;
    const appliedExpression = config?.expression ?? '';
    const [draft, setDraft] = useState(appliedExpression);
    const textareaRef = useRef<HTMLTextAreaElement>(null);

    // The same atoms, with the same analysis's properties, that the viewer selects from.
    const { atoms: atomBuffer, isLoading: isLoadingAtoms } = useExpressionFrameAtoms({
        trajectoryId,
        pipelineKey,
        timestep: currentTimestep
    });

    const { frame, cellVolume } = useExpressionFrameVariables(trajectoryId, currentTimestep);

    // Typing stays responsive on large frames: the count follows the draft as soon as it can.
    const deferredDraft = useDeferredValue(draft);
    const { matchCount, isValid, error } = useExpressionSelect(
        deferredDraft,
        atomBuffer,
        frame,
        cellVolume
    );

    // The field grows with the expression instead of showing a resize handle.
    useLayoutEffect(() => {
        const textarea = textareaRef.current;
        if (!textarea) return;
        textarea.style.height = 'auto';
        textarea.style.height = `${textarea.scrollHeight}px`;
    }, [draft]);

    const hasExpression = draft.trim().length > 0;
    const isDirty = draft !== appliedExpression;
    const isEvaluatingDraft = deferredDraft !== draft;
    const canApply = hasExpression && isDirty && !isEvaluatingDraft && isValid;
    const isDelete = action === 'delete';

    const atomCount = atomBuffer?.count ?? 0;
    const hasCount = hasExpression && isValid && matchCount !== null;

    let status: string | null = null;
    if (hasExpression && isLoadingAtoms) {
        status = 'Loading atoms…';
    } else if (hasCount) {
        status = `${matchCount.toLocaleString()} of ${atomCount.toLocaleString()} atoms`;
    }

    const applyLabel = isDelete && hasCount
        ? `Delete ${matchCount.toLocaleString()} atoms`
        : 'Apply';

    const handleApply = () => {
        patch({ expression: draft });
        onSave?.();
    };

    return (
        <StageEditorLayout
            footer={(
                <div className='flex flex-row items-center justify-end gap-2'>
                    {isDirty && (
                        <Button
                            variant='ghost'
                            size='sm'
                            className='text-xs'
                            onPress={() => setDraft(appliedExpression)}
                        >
                            Revert
                        </Button>
                    )}
                    <Button
                        variant={isDelete ? 'danger' : 'primary'}
                        size='sm'
                        className='text-xs'
                        onPress={handleApply}
                        isDisabled={!canApply}
                    >
                        {applyLabel}
                    </Button>
                </div>
            )}
        >
            <div
                className={cn(
                    'flex flex-col rounded-xl bg-surface-secondary transition-shadow focus-within:ring-2 focus-within:ring-foreground/20',
                    hasExpression && !isValid && error && 'ring-1 ring-danger/70 focus-within:ring-danger/70'
                )}
            >
                <textarea
                    ref={textareaRef}
                    // Its container draws the focus ring; this slot opts out of the global outline.
                    data-slot='expression-textarea'
                    className='w-full resize-none overflow-hidden bg-transparent px-2.5 pb-1 pt-2 font-mono text-xs leading-[1.5] text-foreground outline-none'
                    rows={2}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder='e.g. Position.X > 10 && StructureType == 2'
                    aria-label='Expression formula'
                    spellCheck={false}
                />
                <div className='flex min-h-5 flex-row items-center justify-between gap-2 px-2.5 pb-1.5 text-2xs tabular-nums text-muted'>
                    <span className='min-w-0 truncate text-danger'>
                        {hasExpression && !isValid ? error : null}
                    </span>
                    {status && <span className='shrink-0'>{status}</span>}
                </div>
            </div>

            <ToggleButtonGroup
                aria-label='With selection'
                selectionMode='single'
                disallowEmptySelection
                selectedKeys={[action]}
                onSelectionChange={(keys) => {
                    for (const key of keys) {
                        const next = String(key);
                        if (isExpressionSelectAction(next)) patch({ action: next });
                    }
                }}
                size='sm'
                className='w-full'
            >
                {ACTION_OPTIONS.map((option) => (
                    <ToggleButton key={option.value} id={option.value} className='flex-1 text-xs'>
                        {option.label}
                    </ToggleButton>
                ))}
            </ToggleButtonGroup>

            {action === 'color' && (
                <div className='flex flex-row items-center justify-between gap-2 text-xs'>
                    <span className='text-muted'>Highlight</span>
                    <ColorPicker
                        value={color}
                        onChange={(next) => patch({ color: next.toString('hex') })}
                    >
                        <ColorPicker.Trigger aria-label='Selection highlight color'>
                            <ColorSwatch size='sm' />
                        </ColorPicker.Trigger>
                        <ColorPicker.Popover>
                            <ColorArea colorSpace='hsb' xChannel='saturation' yChannel='brightness'>
                                <ColorArea.Thumb />
                            </ColorArea>
                            <ColorSlider colorSpace='hsb' channel='hue' aria-label='Hue'>
                                <ColorSlider.Track>
                                    <ColorSlider.Thumb />
                                </ColorSlider.Track>
                            </ColorSlider>
                            <ColorField aria-label='Hex color'>
                                <ColorField.Group>
                                    <ColorField.Input />
                                </ColorField.Group>
                            </ColorField>
                        </ColorPicker.Popover>
                    </ColorPicker>
                </div>
            )}
        </StageEditorLayout>
    );
};

export default ExpressionSelectStageEditor;
