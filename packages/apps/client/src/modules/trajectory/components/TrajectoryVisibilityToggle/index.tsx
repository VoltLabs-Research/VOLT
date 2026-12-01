import { Switch } from '@heroui/react';
import { trajectoryCopy } from '@/modules/trajectory/i18n/errors';
import { useMutation } from '@pollium/readable-react/query/useMutation';
import { trajectoryRoutes } from '@volt/contracts/modules/trajectory/routes';
import { ErrorSurface } from '@/shared/contracts/errors';
import { reportError } from '@/shared/errors/core/report-error';
import { sileo } from 'sileo';
import { useCallback, useState } from 'react';
import { publicLinkReach } from '@/modules/trajectory/utils/public-link-reach';

interface TrajectoryVisibilityToggleProps {
    trajectoryId: string;
    isPublic: boolean;
}

const TrajectoryVisibilityToggle = ({
    trajectoryId,
    isPublic
}: TrajectoryVisibilityToggleProps) => {
    // The canvas reads the trajectory through its public routes, which sit outside the team's branch.
    const updateMutation = useMutation(trajectoryRoutes.update, {
        path: { trajectoryId },
        invalidates: [trajectoryRoutes.canvasBootstrap, trajectoryRoutes.canvasTrajectory]
    });
    const [optimisticValue, setOptimisticValue] = useState<boolean | null>(null);

    const effectivePublic = optimisticValue ?? isPublic;

    const handleChange = useCallback(async (nextPressed: boolean) => {
        if (nextPressed === effectivePublic) {
            return;
        }

        setOptimisticValue(nextPressed);

        try {
            await updateMutation.run({ body: { isPublic: nextPressed } });

            sileo.success({
                title: nextPressed
                    ? 'Trajectory is now public'
                    : 'Trajectory is now private'
            });
        } catch (error) {
            reportError(error, {
                surface: ErrorSurface.Toast,
                fallbackTitle: 'Failed to update visibility',
                copy: trajectoryCopy
            });
        } finally {
            setOptimisticValue(null);
        }
    }, [effectivePublic, updateMutation]);

    const labelId = `trajectory-visibility-label-${trajectoryId}`;
    const descriptionId = `trajectory-visibility-description-${trajectoryId}`;

    return (
        <div className='flex flex-row items-center justify-between gap-4'>
            <div className='flex flex-1 flex-col gap-0.5'>
                <h4 className='text-sm font-medium text-foreground' id={labelId}>
                    Public visibility
                </h4>
                <p className='text-xs text-muted' id={descriptionId}>
                    {publicLinkReach()}
                </p>
            </div>
            <Switch
                isSelected={effectivePublic}
                onChange={handleChange}
                isDisabled={updateMutation.loading}
                aria-labelledby={labelId}
                aria-describedby={descriptionId}
            >
                <Switch.Content>
                    <Switch.Control>
                        <Switch.Thumb />
                    </Switch.Control>
                </Switch.Content>
            </Switch>
        </div>
    );
};

export default TrajectoryVisibilityToggle;
