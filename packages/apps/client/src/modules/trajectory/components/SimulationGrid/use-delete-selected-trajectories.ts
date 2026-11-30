import useDeleteTrajectory from '../../hooks/trajectory/use-delete-trajectory';
import { trajectoryCopy } from '@/modules/trajectory/i18n/errors';
import { confirm, ConfirmActionTone } from '@/shared/ui/hooks/use-confirm';
import { showPromise } from '@/shared/ui/hooks/toast';
import { createCrudToastOptions } from '@/shared/ui/utils/toast-options';
import useSelectionParams from '@/shared/ui/hooks/use-selection-params';
import { useCallback } from 'react';

export default function useDeleteSelectedTrajectories() {
    const { selectedIds, clearSelection } = useSelectionParams();
    const { deleteTrajectory } = useDeleteTrajectory();

    const deleteSelectedTrajectories = useCallback(async () => {
        const isConfirmed = await confirm({
            title: selectedIds.length === 1 ? 'Delete selected trajectory?' : `Delete ${selectedIds.length} selected trajectories?`,
            description: 'This permanently deletes the selected trajectory data and cannot be undone.',
            confirmText: selectedIds.length === 1 ? 'Delete trajectory' : 'Delete trajectories',
            cancelText: 'Cancel',
            tone: ConfirmActionTone.Danger
        });

        if (!isConfirmed) {
            return;
        }

        await showPromise(
            Promise.all(selectedIds.map((id) => deleteTrajectory(id))).then(clearSelection),
            {
                ...createCrudToastOptions({
                    action: 'Deleting',
                    subject: `${selectedIds.length} trajectories`
                }),
                copy: trajectoryCopy
            }
        );
    }, [clearSelection, deleteTrajectory, selectedIds]);

    return deleteSelectedTrajectories;
}
