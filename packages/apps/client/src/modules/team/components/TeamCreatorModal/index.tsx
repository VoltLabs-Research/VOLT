import { upsertLoadedTeam } from '@/modules/team/hooks/team/queries';
import { teamCopy } from '@/modules/team/i18n/errors';
import { useTeamStore } from '@/modules/team/store/team/use-team-store';
import FormField from '@/shared/ui/components/FormField';
import ModalFooterActions from '@/shared/ui/components/ModalFooterActions';
import { showPromise } from '@/shared/ui/hooks/toast';
import { Modal } from '@/shared/ui/modal/Modal';
import { resetModal } from '@/shared/ui/modal/use-modal-store';
import { createPromiseToastOptions } from '@/shared/ui/utils/toast-options';
import { teamRoutes } from '@volt/contracts/modules/team/routes';
import { useForm } from '@pollium/readable-react/forms/useForm';
import { useMutation } from '@pollium/readable-react/query/useMutation';

const MODAL_ID = 'team-creator-modal';
const TEAM_CREATOR_FORM_ID = 'team-creator-form';

interface TeamCreatorModalProps {
    isRequired?: boolean;
}

const TEAM_CREATOR_TOAST_OPTIONS = createPromiseToastOptions({
    loading: 'Creating team...',
    success: 'Team created successfully',
    error: 'Failed to create team'
});

export const TeamCreatorModal = ({
    isRequired = false
}: TeamCreatorModalProps) => {
    const createTeam = useMutation(teamRoutes.create);
    const setSelectedTeamId = useTeamStore((state) => state.setSelectedTeamId);

    // The names are trimmed before they are sent, so the form submits through the mutation.
    const form = useForm({
        initial: { name: '', description: '' },
        copy: teamCopy,
        submit: ({ name, description }) => showPromise(
            createTeam.run({ body: { name: name.trim(), description: description.trim() } }),
            { ...TEAM_CREATOR_TOAST_OPTIONS, copy: teamCopy }
        ),
        onDone: (team) => {
            upsertLoadedTeam(team);
            setSelectedTeamId(team._id);
            closeTeamCreatorModal();
        }
    });

    const closeTeamCreatorModal = () => {
        resetModal(MODAL_ID, () => form.reset());
    };

    const handleClose = () => {
        if (isRequired) return;
        closeTeamCreatorModal();
    };

    return (
        <Modal
            id={MODAL_ID}
            title='Create Team'
            description='Create a new workspace for your trajectories.'
            width='450px'
            footer={(
                <ModalFooterActions
                    secondary={!isRequired ? {
                        label: 'Cancel',
                        onPress: handleClose,
                        isDisabled: form.submitting
                    } : undefined}
                    primary={{
                        label: 'Create Team',
                        type: 'submit',
                        form: TEAM_CREATOR_FORM_ID,
                        isPending: form.submitting,
                        isDisabled: !form.values.name.trim() || form.submitting
                    }}
                />
            )}
        >
            <form id={TEAM_CREATOR_FORM_ID} onSubmit={form.handleSubmit} noValidate className='flex flex-col gap-5'>
                <FormField
                    {...form.field('name')}
                    label='Team Name'
                    placeholder='Ex. My Research Group'
                    disabled={form.submitting}
                    autoFocus
                />

                <FormField
                    {...form.field('description')}
                    label='Description (Optional)'
                    placeholder='What is this team for?'
                    disabled={form.submitting}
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
