import { invalidate } from '@pollium/readable-react/query/useMutation';
import { removeData } from '@pollium/readable-react/query/data';
import { trajectoryRoutes } from '@volt/contracts/modules/trajectory/routes';

// Folder rows carry their trajectories' stats and previews, so they change with any trajectory.
export const refreshTrajectories = (): Promise<void> => {
    return invalidate(trajectoryRoutes.list, trajectoryRoutes.listFolders);
};

// A preview rendered again replaces the one a card remembers.
export const refreshTrajectoryPreview = (trajectoryId: string): void => {
    removeData(trajectoryRoutes.getPreview, { path: { trajectoryId } });
};
