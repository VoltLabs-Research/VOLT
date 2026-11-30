import { deleteClusterDescription } from '@/modules/cluster/utils/delete-cluster-description';
import { DELETE_CLUSTER_MODAL_ID } from '@/modules/cluster/contracts/modal-ids';
import ModalFooterActions from '@/shared/ui/components/ModalFooterActions';
import { Modal } from '@/shared/ui/modal/Modal';
import { closeModal } from '@/shared/ui/modal/use-modal-store';
import PasswordConfirmationPrompt from '@/modules/cluster/components/shared/PasswordConfirmationPrompt';
import { useState } from 'react';
import { TeamClusterStatus } from '@volt/contracts/modules/cluster/domain';
import type { DeleteTeamClusterResponse } from '@volt/contracts/modules/cluster/domain';
import type { TeamCluster } from '@volt/contracts/modules/cluster/domain';
import Scrollable from '@/shared/ui/components/Scrollable';
import { authCopy } from '@/modules/auth/i18n/errors';
import { isApiError, resolveErrorTitle } from '@/shared/errors/core/report-error';
import type { AuthErrors } from '@volt/contracts/modules/auth/errors';
import type { ErrorCode } from '@pollium/readable-contracts/errors';

const PASSWORD_INCORRECT: ErrorCode<typeof AuthErrors> = 'Auth::PasswordIncorrect';


interface DeleteClusterModalProps {
    teamCluster: TeamCluster | null;
    onDelete: (password: string) => Promise<DeleteTeamClusterResponse>;
}

const DeleteClusterModal = ({ teamCluster, onDelete }: DeleteClusterModalProps) => {
    const [password, setPassword] = useState('');
    const [error, setError] = useState<string | undefined>();
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [result, setResult] = useState<DeleteTeamClusterResponse | null>(null);

    const isConnectedCluster = teamCluster?.status === TeamClusterStatus.Connected;

    const handleClose = () => {
        setPassword('');
        setError(undefined);
        setResult(null);
        closeModal(DELETE_CLUSTER_MODAL_ID);
    };

    const handleSubmit = async () => {
        if (!password.trim()) {
            setError('Password confirmation is required');
            return;
        }

        setIsSubmitting(true);

        try {
            const nextResult = await onDelete(password);
            if (nextResult.manualUninstallRequired) {
                setResult(nextResult);
                setPassword('');
                return;
            }

            handleClose();
        } catch (failure: unknown) {
            // The toast already said it failed; a wrong password is the field's to say.
            if (isApiError(failure) && failure.code === PASSWORD_INCORRECT) {
                setError(resolveErrorTitle(failure, 'That password is not right', authCopy));
            }
        } finally {
            setIsSubmitting(false);
        }
    };

    const modalDescription = isConnectedCluster
        ? 'Deleting a connected cluster requests uninstall through the daemon first. Volt keeps the cluster in deleting state until cleanup is confirmed or the runtime stops heartbeating.'
        : 'Deleting an offline cluster removes its control-plane record immediately. Remote uninstall cannot be guaranteed, so Volt may show a manual cleanup command.';

    return (
        <Modal
            id={DELETE_CLUSTER_MODAL_ID}
            title={`Delete ${teamCluster?.name ?? 'cluster'}`}
            description={modalDescription}
            footer={(
                <ModalFooterActions
                    secondary={{
                        label: result ? 'Done' : 'Cancel',
                        onPress: handleClose,
                        isDisabled: isSubmitting
                    }}
                    primary={result ? undefined : {
                        label: 'Delete cluster',
                        variant: 'danger',
                        onPress: handleSubmit,
                        isPending: isSubmitting
                    }}
                />
            )}
        >
            <div className='flex flex-col gap-4'>
                {!result && (
                    <PasswordConfirmationPrompt
                        description='Confirm your password to continue with the uninstall and delete flow.'
                        password={password}
                        error={error}
                        onPasswordChange={(nextPassword) => {
                            setPassword(nextPassword);
                            if (error) {
                                setError(undefined);
                            }
                        }}
                    />
                )}
                {result?.manualUninstallRequired && (
                    <>
                        <p className='text-sm text-muted'>
                            {deleteClusterDescription(result)}
                        </p>
                        {result.manualUninstallCommand && (
                            <Scrollable className='p-4 rounded-xl bg-foreground/4 font-mono text-xs'>
                                {result.manualUninstallCommand}
                            </Scrollable>
                        )}
                    </>
                )}
            </div>
        </Modal>
    );
};

export default DeleteClusterModal;
