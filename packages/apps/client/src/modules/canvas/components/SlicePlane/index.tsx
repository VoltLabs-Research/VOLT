import FormField from '@/shared/ui/components/FormField';
import useSlicePlane from './use-slice-plane';

interface SlicePlaneProps {
    stageId: string;
    trajectoryId?: string;
}

const SlicePlane = ({ stageId, trajectoryId }: SlicePlaneProps) => {
    const {
        distanceInput,
        normalInputs,
        reverseOrientation,
        visualizePlane,
        handleDistanceChange,
        handleNormalChange,
        handleReverseOrientationChange,
        handleVisualizePlaneChange
    } = useSlicePlane(stageId, trajectoryId);

    return (
        <div className='flex flex-col gap-2 canvas-slice-plane'>
            <div className='flex flex-row items-center justify-between gap-2'>
                <span className='text-xs text-muted'>Coordinates</span>
                <span className='text-xs text-muted'>Cartesian Coordinates</span>
            </div>

            <FormField
                name="slice-plane-distance"
                fieldType="input"
                label="Distance"
                value={distanceInput}
                onChange={handleDistanceChange}
                inputProps={{ inputMode: 'decimal' }}
                variant="canvas"
            />

            <FormField
                name="slice-plane-normal-x"
                fieldType="input"
                label="Normal X"
                value={normalInputs.x}
                onChange={handleNormalChange('x')}
                inputProps={{ inputMode: 'decimal' }}
                variant="canvas"
            />

            <FormField
                name="slice-plane-normal-y"
                fieldType="input"
                label="Normal Y"
                value={normalInputs.y}
                onChange={handleNormalChange('y')}
                inputProps={{ inputMode: 'decimal' }}
                variant="canvas"
            />

            <FormField
                name="slice-plane-normal-z"
                fieldType="input"
                label="Normal Z"
                value={normalInputs.z}
                onChange={handleNormalChange('z')}
                inputProps={{ inputMode: 'decimal' }}
                variant="canvas"
            />

            <FormField
                name="slice-plane-reverse-orientation"
                fieldType="checkbox"
                label="Reverse Orientation"
                value={reverseOrientation}
                onChange={handleReverseOrientationChange}
                variant="canvas"
            />

            <FormField
                name="slice-plane-visualize-plane"
                fieldType="checkbox"
                label="Visualize Plane"
                value={visualizePlane}
                onChange={handleVisualizePlaneChange}
                variant="canvas"
            />
        </div>
    );
};

export default SlicePlane;
