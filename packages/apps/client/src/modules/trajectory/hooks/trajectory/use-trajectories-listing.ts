import { extractTrajectoryTimesteps } from '@/modules/canvas/utils/selected-timestep-analysis';
import type { Trajectory } from '@volt/contracts/modules/trajectory/domain';
import {
    createTrajectoryFolderRow,
    createTrajectoryItemRow,
    getTrajectoryListingDraggableId,
    getTrajectoryListingDroppableId,
    isTrajectoryFolderRow,
    isTrajectoryItemRow,
    resolveTrajectoryListingDroppableFolderId
} from '@/modules/trajectory/utils/listing';
import type { TrajectoryItemRow } from '@/modules/trajectory/contracts/listing';
import { buildAtomsViewerPath } from '@/modules/trajectory/utils/build-atoms-viewer-path';
import { isTrajectoryNavigable } from '@/modules/trajectory/utils/trajectory-status';
import { trajectoryCopy } from '@/modules/trajectory/i18n/errors';
import { SOCKET_TRAJECTORY_EVENTS } from '@/modules/socket/events/trajectory';
import useSocketEvent from '@/modules/socket/hooks/use-socket-event';
import useTeamPermissions from '@/modules/team/hooks/team/use-team-permissions';
import { runAction } from '@/shared/ui/actions/run-action';
import useFolderedResourceListing from '@/shared/ui/hooks/use-foldered-resource-listing';
import { createFolderedListingResource } from '@/shared/ui/hooks/foldered-resource-listing-helpers';
import type { ActionConfig } from '@/shared/ui/hooks/use-listing-actions';
import { confirm, ConfirmActionTone } from '@/shared/ui/hooks/use-confirm';
import type { MenuOption } from '@/shared/contracts/menu';
import { Download, FolderInput, Table, Trash2 } from 'lucide-react';
import { useCallback } from 'react';
import { useMutation } from '@pollium/readable-react/query/useMutation';
import { trajectoryRoutes } from '@volt/contracts/modules/trajectory/routes';
import useTrajectoryFilePicker from './use-trajectory-file-picker';
import useDownloadTrajectory from './use-download-trajectory';
import useDeleteTrajectory from './use-delete-trajectory';
import { refreshTrajectories } from './refresh';
import { useNavigate } from 'react-router-dom';

export const trajectoriesListingResource = createFolderedListingResource({
    subject: 'Trajectory',
    singularName: 'trajectory',
    pluralName: 'trajectories',
    permissionPrefix: 'trajectory',
    routes: {
        items: trajectoryRoutes.list,
        folders: {
            list: trajectoryRoutes.listFolders,
            get: trajectoryRoutes.getFolder,
            create: trajectoryRoutes.createFolder,
            update: trajectoryRoutes.updateFolder,
            remove: trajectoryRoutes.removeFolder
        }
    },
    copy: trajectoryCopy
});

const DELETE_TOAST = { ...trajectoriesListingResource.toasts.delete, copy: trajectoryCopy };

const refreshListing = () => {
    void refreshTrajectories();
};

const buildDeleteTrajectoryMenuOption = (
    targets: Trajectory[],
    confirmDeletion: (targets: Trajectory[]) => Promise<void>
): MenuOption => {
    const label = targets.length === 1 ? 'Delete trajectory' : 'Delete trajectories';

    return {
        label,
        icon: Trash2,
        destructive: true,
        onClick: () => confirmDeletion(targets)
    };
};

const useTrajectoriesListing = () => {
    const navigate = useNavigate();
    const { canAccess } = useTeamPermissions();
    const canCreate = canAccess(['trajectory:create']);
    const canDeleteTrajectories = canAccess(['trajectory:delete']);
    const canMoveTrajectories = canAccess(['trajectory:update']);
    const { deleteTrajectory } = useDeleteTrajectory();
    // The folders carry their trajectories' stats, so a move changes both rows.
    const { run: moveTrajectory } = useMutation(trajectoryRoutes.move, { invalidates: [trajectoryRoutes.listFolders] });
    const { downloadTrajectory } = useDownloadTrajectory();

    // Another member, or a finished job, changing a trajectory changes these rows too.
    useSocketEvent(SOCKET_TRAJECTORY_EVENTS.CREATED, refreshListing);
    useSocketEvent(SOCKET_TRAJECTORY_EVENTS.UPDATED, refreshListing);
    useSocketEvent(SOCKET_TRAJECTORY_EVENTS.DELETED, refreshListing);

    const moveTrajectoryToFolder = useCallback((trajectoryId: string, folderId: string | null) => {
        return moveTrajectory({
            path: { trajectoryId },
            body: { folderId }
        });
    }, [moveTrajectory]);

    const openTrajectory = useCallback((trajectory: Trajectory) => {
        if (!isTrajectoryNavigable(trajectory.status)) {
            return;
        }
        navigate(`/canvas/${trajectory._id}`);
    }, [navigate]);

    const handleDeleteTrajectories = useCallback(async (targets: Trajectory[]) => {
        const deleteLabel = targets.length === 1 ? 'Delete trajectory' : 'Delete trajectories';
        const isConfirmed = await confirm({
            title: targets.length === 1
                ? `Delete trajectory "${targets[0].name}"?`
                : `Delete ${targets.length} trajectories?`,
            description: 'This permanently deletes the selected trajectory data and cannot be undone.',
            confirmText: deleteLabel,
            cancelText: 'Cancel',
            tone: ConfirmActionTone.Danger
        });

        if (!isConfirmed) {
            return;
        }

        for (const trajectory of targets) {
            await runAction({
                action: () => deleteTrajectory(trajectory._id),
                toast: DELETE_TOAST
            });
        }
    }, [deleteTrajectory]);

    const getTrajectoryActions = useCallback(({ openMove }: { openMove: (trajectory: TrajectoryItemRow) => void }): Record<string, ActionConfig<TrajectoryItemRow>> => ({
        view: {
            label: 'View Scene',
            handler: ({ item: trajectory }) => openTrajectory(trajectory),
            requiredPermission: 'trajectory:read'
        },
        viewAtoms: {
            label: 'Inspect Atoms',
            icon: Table,
            handler: ({ item: trajectory }) => {
                const firstTimestep = trajectory.firstTimestep ?? extractTrajectoryTimesteps(trajectory)[0];
                if (firstTimestep === undefined) {
                    return;
                }
                navigate(buildAtomsViewerPath({
                    trajectoryId: trajectory._id,
                    timestep: firstTimestep
                }));
            },
            requiredPermission: 'trajectory:read'
        },
        export: {
            label: 'Export',
            icon: Download,
            handler: ({ item: trajectory }) => downloadTrajectory({
                trajectoryId: trajectory._id,
                filename: trajectory.name || trajectory._id,
                archive: true
            }),
            requiredPermission: 'trajectory:read'
        },
        move: {
            label: 'Move to Folder',
            icon: FolderInput,
            handler: ({ item: trajectory }) => openMove(trajectory),
            requiredPermission: 'trajectory:update'
        }
    }), [downloadTrajectory, navigate, openTrajectory]);

    const appendTrajectoryDeleteOption = useCallback((options: MenuOption[], {
        item,
        selectedItems
    }: {
        item: TrajectoryItemRow;
        selectedItems: TrajectoryItemRow[];
    }): MenuOption[] => {
        if (!canDeleteTrajectories) {
            return options;
        }

        return [
            ...options,
            buildDeleteTrajectoryMenuOption(selectedItems.length > 0 ? selectedItems : [item], handleDeleteTrajectories)
        ];
    }, [canDeleteTrajectories, handleDeleteTrajectories]);

    const folderedListing = useFolderedResourceListing({
        ...trajectoriesListingResource.listingOptions,
        mapFolderRow: createTrajectoryFolderRow,
        mapItemRow: createTrajectoryItemRow,
        canMoveItems: canMoveTrajectories,
        activationDistance: 8,
        getDraggableId: getTrajectoryListingDraggableId,
        getDroppableId: getTrajectoryListingDroppableId,
        isItemRow: isTrajectoryItemRow,
        isFolderRow: isTrajectoryFolderRow,
        moveItem: moveTrajectoryToFolder,
        getMoveFolderIdFromDroppableId: resolveTrajectoryListingDroppableFolderId,
        getItemActions: getTrajectoryActions,
        mapItemMenuOptions: appendTrajectoryDeleteOption,
        onOpenItem: openTrajectory
    });

    const { fileInputRef, handlePickerChange, openFilePicker, isUploading } = useTrajectoryFilePicker(
        undefined,
        folderedListing.currentFolderId
    );

    return {
        ...folderedListing,
        canCreate,
        fileInputRef,
        handleCreate: openFilePicker,
        handlePickerChange,
        isUploading
    };
};

export default useTrajectoriesListing;
