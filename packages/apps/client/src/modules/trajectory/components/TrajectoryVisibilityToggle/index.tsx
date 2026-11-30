import { Switch } from '@heroui/react';
import { CANVAS_QUERY_KEYS } from '@/modules/canvas/hooks/queries';
import { trajectoryCopy } from '@/modules/trajectory/i18n/errors';
import { useMutation } from '@pollium/readable-react/query/useMutation';
import { trajectoryRoutes } from '@volt/contracts/modules/trajectory/routes';
import { ErrorSurface } from '@/shared/contracts/errors';
import { reportError } from '@/shared/errors/core/report-error';
import queryClient from '@/shared/query/query-client';
import { sileo } from 'sileo';
import { useCallback, useState } from 'react';

interface TrajectoryVisibilityToggleProps {
    trajectoryId: string;
    isPublic: boolean;
}

const TrajectoryVisibilityToggle = ({
    trajectoryId,
    isPublic
}: TrajectoryVisibilityToggleProps) => {
    const updateMutation = useMutation(trajectoryRoutes.update, { path: { trajectoryId } });
    const [optimisticValue, setOptimisticValue] = useState<boolean | null>(null);

    const effectivePublic = optimisticValue ?? isPublic;

    const handleChange = useCallback(async (nextPressed: boolean) => {
        if (nextPressed === effectivePublic) {
            return;
        }

        setOptimisticValue(nextPressed);

        try {
            await updateMutation.run({ body: { isPublic: nextPressed } });

            // The canvas still reads the trajectory through react-query.
            await Promise.all([
                queryClient.invalidateQueries({
                    queryKey: CANVAS_QUERY_KEYS.bootstrap({ trajectoryId })
                }),
                queryClient.invalidateQueries({
                    queryKey: CANVAS_QUERY_KEYS.trajectory({ trajectoryId })
                })
            ]);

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
    }, [effectivePublic, trajectoryId, updateMutation]);

    const labelId = `trajectory-visibility-label-${trajectoryId}`;
    const descriptionId = `trajectory-visibility-description-${trajectoryId}`;

    return (
        <div className='flex flex-row items-center justify-between gap-4'>
            <div className='flex flex-1 flex-col gap-0.5'>
                <h4 className='text-sm font-medium text-foreground' id={labelId}>
                    Public visibility
                </h4>
                <p className='text-xs text-muted' id={descriptionId}>
                    Anyone with the link can view this trajectory.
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
