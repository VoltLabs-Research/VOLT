import useDeleteTrajectory from '@/modules/trajectory/hooks/trajectory/use-delete-trajectory';
import { trajectoryCopy } from '@/modules/trajectory/i18n/errors';
import useDownloadTrajectory from '@/modules/trajectory/hooks/trajectory/use-download-trajectory';
import ContextMenuPopover from '@/shared/ui/components/ContextMenuPopover';
import { showPromise } from '@/shared/ui/hooks/toast';
import type { PromiseToastOptions } from '@/shared/ui/utils/toast-options';
import { confirm, ConfirmActionTone } from '@/shared/ui/hooks/use-confirm';
import { Crosshair, Download, EllipsisVertical, FolderInput, Pencil, Trash2 } from 'lucide-react';
import { useCallback } from 'react';
import type { MenuOption } from '@/shared/contracts/menu';
import { useNavigate } from 'react-router-dom';

interface SimulationCardMenuProps {
    trajectoryId: string;
    name: string;
    isNavigable: boolean;
    onRename: () => void;
    onMoveToFolder?: () => void;
}

const DELETE_TRAJECTORY_TOAST: PromiseToastOptions<void> = {
    loading: { title: 'Deleting trajectory...' },
    success: { title: 'Trajectory deleted' },
    error: { title: 'Failed to delete trajectory' },
    copy: trajectoryCopy
};

export default function SimulationCardMenu({
    trajectoryId,
    name,
    isNavigable,
    onRename,
    onMoveToFolder
}: SimulationCardMenuProps) {
    const navigate = useNavigate();
    const { deleteTrajectory, isDeleting } = useDeleteTrajectory();
    const { downloadTrajectory, isDownloading: isExporting } = useDownloadTrajectory();

    const handleViewScene = useCallback(() => {
        if (!isNavigable) {
            return;
        }
        navigate(`/canvas/${trajectoryId}`);
    }, [isNavigable, navigate, trajectoryId]);

    const handleExport = useCallback(() => {
        void downloadTrajectory({
            trajectoryId,
            filename: name || trajectoryId,
            archive: true
        });
    }, [downloadTrajectory, name, trajectoryId]);

    const handleDelete = useCallback(async () => {
        const isConfirmed = await confirm({
            title: `Delete trajectory "${name}"?`,
            description: 'This permanently deletes the trajectory and cannot be undone.',
            confirmText: 'Delete trajectory',
            cancelText: 'Cancel',
            tone: ConfirmActionTone.Danger
        });

        if (!isConfirmed) {
            return;
        }

        await showPromise(deleteTrajectory(trajectoryId), DELETE_TRAJECTORY_TOAST);
    }, [deleteTrajectory, trajectoryId, name]);

    const options: MenuOption[] = [{
        onClick: handleViewScene,
        label: 'View scene',
        icon: Crosshair,
        disabled: !isNavigable
    }, {
        onClick: handleExport,
        label: 'Export',
        icon: Download,
        disabled: isExporting
    }, {
        onClick: onRename,
        label: 'Rename',
        icon: Pencil
    }, ...(onMoveToFolder ? [{
        onClick: onMoveToFolder,
        label: 'Move to folder',
        icon: FolderInput
    }] : []), {
        onClick: handleDelete,
        label: 'Delete',
        icon: Trash2,
        destructive: true,
        disabled: isDeleting
    }];

    return (
        <ContextMenuPopover
            id={`simulation-card-popover-${trajectoryId}`}
            trigger={(
                <button
                    type='button'
                    className='flex size-8 cursor-pointer items-center justify-center rounded-lg border-0 bg-canvas/70 text-muted transition-colors duration-150 hover:bg-canvas hover:text-foreground'
                    title={`Open actions for ${name}`}
                    aria-label={`Open actions for ${name}`}
                >
                    <EllipsisVertical size={16} />
                </button>
            )}
            options={options}
            triggerAction='click'
            placement='bottom-end'
            ariaLabel={`Actions for ${name}`}
            menuLabel={`Actions for ${name}`}
        />
    );
}
