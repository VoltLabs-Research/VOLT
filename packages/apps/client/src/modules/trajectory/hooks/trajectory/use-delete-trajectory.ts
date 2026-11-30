import { useMutation } from '@pollium/readable-react/query/useMutation';
import { trajectoryRoutes } from '@volt/contracts/modules/trajectory/routes';
import { useCallback } from 'react';

// A DELETE refreshes the team's trajectories above it; the folders carry their stats too.
const useDeleteTrajectory = () => {
    const { run, loading } = useMutation(trajectoryRoutes.remove, { invalidates: [trajectoryRoutes.listFolders] });

    const deleteTrajectory = useCallback((trajectoryId: string) => run({ path: { trajectoryId } }), [run]);

    return { deleteTrajectory, isDeleting: loading };
};

export default useDeleteTrajectory;
