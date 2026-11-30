import { trajectoryCopy } from '@/modules/trajectory/i18n/errors';
import { ErrorSurface } from '@/shared/contracts/errors';
import { reportError } from '@/shared/errors/core/report-error';
import { useMutation } from '@pollium/readable-react/query/useMutation';
import { trajectoryRoutes } from '@volt/contracts/modules/trajectory/routes';
import { sileo } from 'sileo';
import { useCallback } from 'react';
import type { UpdateTrajectoryInput } from '@volt/contracts/modules/trajectory/http';

// A PATCH refreshes the trajectory and the team's list above it.
export default function useUpdateTrajectory() {
    const { run } = useMutation(trajectoryRoutes.update);

    const updateTrajectory = useCallback(async (trajectoryId: string, data: UpdateTrajectoryInput) => {
        try {
            await run({ path: { trajectoryId }, body: data });
            sileo.success({ title: 'Trajectory updated' });
        } catch (error: unknown) {
            reportError(error, {
                surface: ErrorSurface.Toast,
                fallbackTitle: 'Failed to update trajectory',
                copy: trajectoryCopy
            });
            throw error;
        }
    }, [run]);

    return updateTrajectory;
}
