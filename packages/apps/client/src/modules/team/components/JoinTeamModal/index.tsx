import { teamCopy } from '@/modules/team/i18n/errors';
import FormField from '@/shared/ui/components/FormField';
import ModalFooterActions from '@/shared/ui/components/ModalFooterActions';
import { Modal } from '@/shared/ui/modal/Modal';
import { resetModal } from '@/shared/ui/modal/use-modal-store';
import { teamRoutes } from '@volt/contracts/modules/team/routes';
import { useForm } from '@pollium/readable-react/forms/useForm';
import { useMutation } from '@pollium/readable-react/query/useMutation';
import type { JoinTeamResponse } from '@volt/contracts/modules/team/domain';

const MODAL_ID = 'join-team-modal';
const JOIN_TEAM_FORM_ID = 'join-team-form';
const INVITE_CODE_LENGTH = 5;

interface JoinTeamModalProps {
    onSuccess?: (result: JoinTeamResponse) => void | Promise<void>;
}

export const JoinTeamModal = ({
    onSuccess
}: JoinTeamModalProps) => {
    // The code is in the path, so the form hands its value to the mutation; joining refreshes /api/teams.
    const joinByCode = useMutation(teamRoutes.joinByCode);

    const form = useForm({
        initial: { code: '' },
        copy: teamCopy,
        submit: ({ code }) => joinByCode.run({ path: { code: code.trim() } }),
        onDone: (result) => {
            closeJoinTeamModal();
            void onSuccess?.(result);
        }
    });

    const closeJoinTeamModal = () => {
        resetModal(MODAL_ID, () => form.reset());
    };

    return (
        <Modal
            id={MODAL_ID}
            title='Join a Team'
            description='Enter the 5-character invite code to join a team.'
            width='400px'
            footer={(
                <ModalFooterActions
                    secondary={{
                        label: 'Cancel',
                        onPress: closeJoinTeamModal,
                        isDisabled: form.submitting
                    }}
                    primary={{
                        label: 'Join Team',
                        type: 'submit',
                        form: JOIN_TEAM_FORM_ID,
                        isPending: form.submitting,
                        isDisabled: form.values.code.trim().length !== INVITE_CODE_LENGTH || form.submitting
                    }}
                />
            )}
        >
            <form
                id={JOIN_TEAM_FORM_ID}
                onSubmit={form.handleSubmit}
                noValidate
                className='flex flex-col gap-5'
            >
                <FormField
                    {...form.field('code')}
                    label='Invite Code'
                    placeholder='Ex. AB1C2'
                    disabled={form.submitting}
                    autoFocus
                />

                {form.submitError && (
                    <p className='rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger-soft-foreground' role='alert'>
                        {form.submitError}
                    </p>
                )}
            </form>
        </Modal>
    );
};
