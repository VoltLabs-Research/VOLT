import { SECRET_KEY_CREATION_MODAL_ID } from '@/modules/team/contracts/modal-ids';
import { Alert, Checkbox, Label } from '@heroui/react';
import { Modal } from '@/shared/ui/modal/Modal';
import { resetModal } from '@/shared/ui/modal/use-modal-store';
import CopyableField from '@/shared/ui/components/CopyableField';
import FormField from '@/shared/ui/components/FormField';
import ModalFooterActions from '@/shared/ui/components/ModalFooterActions';
import { secretKeyCopy } from '@/modules/team/i18n/errors';
import { fieldChecks } from '@/shared/forms/field-checks';
import { secretKeyRoutes } from '@volt/contracts/modules/team/routes';
import { useForm } from '@pollium/readable-react/forms/useForm';
import { sileo } from 'sileo';
import { useSelectedTeam } from '@/modules/team/hooks/team/use-selected-team';
import useTeamAccess from '@/modules/team/hooks/team/use-team-access';
import { grantableTeamRoleOptions } from '@/modules/team/utils/team/role-options';
import { TeamRole } from '@volt/contracts/modules/team/access';
import { useState } from 'react';

const SECRET_KEY_CREATION_FORM_ID = 'secret-key-creation-form';

export const SecretKeyCreationModal = () => {
    const selectedTeam = useSelectedTeam();
    const { role: actorRole } = useTeamAccess();

    const [generatedKey, setGeneratedKey] = useState<string | null>(null);
    const [hasConfirmedCopy, setHasConfirmedCopy] = useState(false);

    // On the keys' branch, so a created key refreshes the list behind the modal. A key starts
    // with the lowest role: what it may do is widened on purpose, never by default.
    const form = useForm(secretKeyRoutes.create, {
        initial: { name: '', role: TeamRole.Viewer },
        path: { teamId: selectedTeam?._id },
        copy: secretKeyCopy,
        validate: ({ name }) => fieldChecks({
            name: !name.trim() && 'Name is required'
        }),
        onDone: (result) => {
            sileo.success({ title: 'Secret key created successfully' });
            setGeneratedKey(result.secretKey);
        }
    });

    const resetState = () => {
        setGeneratedKey(null);
        setHasConfirmedCopy(false);
        form.reset();
    };

    const handleClose = () => {
        if (generatedKey && !hasConfirmedCopy) {
            return;
        }

        resetModal(SECRET_KEY_CREATION_MODAL_ID, resetState);
    };

    // A key acts with its role, so it gets no role above its creator's.
    const roleOptions = grantableTeamRoleOptions(actorRole);

    return (
        <Modal
            id={SECRET_KEY_CREATION_MODAL_ID}
            title={generatedKey ? 'Secret Key Created' : 'Create Secret Key'}
            dismissible={!generatedKey || hasConfirmedCopy}
            description={
                generatedKey
                    ? 'Please copy this secret key and store it securely. You will not be able to see it again.'
                    : 'Create a new secret key to access the VoltLabs API.'
            }
            footer={
                <ModalFooterActions
                    secondary={generatedKey ? undefined : {
                        label: 'Cancel',
                        onPress: handleClose,
                        isDisabled: form.submitting
                    }}
                    primary={generatedKey ? {
                        label: 'Done',
                        onPress: handleClose,
                        isDisabled: !hasConfirmedCopy
                    } : {
                        label: 'Create Key',
                        type: 'submit',
                        form: SECRET_KEY_CREATION_FORM_ID,
                        isPending: form.submitting
                    }}
                />
            }
        >
            <form id={SECRET_KEY_CREATION_FORM_ID} onSubmit={form.handleSubmit} noValidate className='flex flex-col gap-5'>
                {generatedKey ? (
                    <>
                        <Alert status='warning' role='alert' aria-live='polite'>
                            <Alert.Content>
                                <Alert.Title>Copy this key now</Alert.Title>
                                <Alert.Description>
                                    This is the only time you&apos;ll see this key. Copy and store it securely now — you won&apos;t be able to view it again after closing.
                                </Alert.Description>
                            </Alert.Content>
                        </Alert>
                        <CopyableField
                            value={generatedKey}
                            successMessage='Secret key copied to clipboard'
                        />
                        <Checkbox isSelected={hasConfirmedCopy} onChange={setHasConfirmedCopy}>
                            <Checkbox.Content>
                                <Checkbox.Control>
                                    <Checkbox.Indicator />
                                </Checkbox.Control>
                                <Label className='text-sm text-muted'>I copied or stored this secret key somewhere safe.</Label>
                            </Checkbox.Content>
                        </Checkbox>
                    </>
                ) : (
                    <>
                        <FormField
                            {...form.field('name')}
                            label='Key Name'
                            placeholder='e.g., Production API Key'
                        />
                        <FormField
                            {...form.field('role')}
                            fieldType='select'
                            variant='inline'
                            label='Role'
                            options={roleOptions}
                            placeholder='Select a role...'
                        />
                        {form.submitError && (
                            <p className='rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger-soft-foreground' role='alert'>
                                {form.submitError}
                            </p>
                        )}
                    </>
                )}
            </form>
        </Modal>
    );
};
