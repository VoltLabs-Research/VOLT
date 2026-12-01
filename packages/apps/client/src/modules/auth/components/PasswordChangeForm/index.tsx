import { fieldChecks } from '@/shared/forms/field-checks';
import FormField from '@/shared/ui/components/FormField';
import { useForm } from '@pollium/readable-react/forms/useForm';
import { Button } from '@heroui/react';
import type { UpdatePasswordInput } from '@volt/contracts/modules/auth/http';
import type { PasswordInfo } from '@volt/contracts/modules/auth/domain';
import { authCopy } from '@/modules/auth/i18n/errors';

interface PasswordChangeFormProps {
    id?: string;
    passwordInfo: PasswordInfo | null;
    isOpen: boolean;
    onSubmit: (data: UpdatePasswordInput) => Promise<void>;
    onCancel: () => void;
}

// Named as the endpoint names them, so the field errors the server answers land on these fields.
interface PasswordValues {
    passwordCurrent: string;
    password: string;
    passwordConfirm: string;
}

const MIN_PASSWORD_LENGTH = 8;

const PasswordChangeForm = ({
    id,
    passwordInfo,
    isOpen,
    onSubmit,
    onCancel
}: PasswordChangeFormProps) => {
    const hasPassword = passwordInfo?.hasPassword ?? false;

    const form = useForm<PasswordValues>({
        initial: {
            passwordCurrent: '',
            password: '',
            passwordConfirm: ''
        },
        validate: (values) => fieldChecks({
            passwordCurrent: hasPassword && !values.passwordCurrent && 'Enter your current password',
            password: values.password.length < MIN_PASSWORD_LENGTH && `At least ${MIN_PASSWORD_LENGTH} characters`,
            passwordConfirm: values.passwordConfirm !== values.password && 'The passwords do not match'
        }),
        copy: authCopy,
        // A wrong or missing current password is said on that field.
        fieldOf: {
            'Auth::PasswordIncorrect': 'passwordCurrent',
            'Auth::CurrentPasswordRequired': 'passwordCurrent'
        },
        submit: ({ passwordCurrent, password }) => onSubmit({
            passwordCurrent: hasPassword ? passwordCurrent : undefined,
            password
        }),
        onDone: () => form.reset()
    });

    if (!isOpen) return null;

    const handleCancel = () => {
        form.reset();
        onCancel();
    };

    return (
        <form id={id} className='flex flex-col gap-4 rounded-2xl bg-foreground/4 p-5' onSubmit={form.handleSubmit} noValidate>
            {hasPassword && (
                <FormField
                    {...form.field('passwordCurrent')}
                    label='Current Password'
                    type='password'
                    placeholder='Enter your current password'
                    inputProps={{
                        autoComplete: 'current-password',
                        inputMode: 'text',
                        spellCheck: false,
                        name: 'currentPassword',
                        autoCapitalize: 'none',
                        autoCorrect: 'off'
                    }}
                />
            )}

            <FormField
                {...form.field('password')}
                label='New Password'
                type='password'
                placeholder={`Enter new password (min. ${MIN_PASSWORD_LENGTH} characters)`}
                inputProps={{
                    autoComplete: 'new-password',
                    inputMode: 'text',
                    spellCheck: false,
                    name: 'newPassword',
                    autoCapitalize: 'none',
                    autoCorrect: 'off'
                }}
            />
            <FormField
                {...form.field('passwordConfirm')}
                label='Confirm New Password'
                type='password'
                placeholder='Confirm your new password'
                inputProps={{
                    autoComplete: 'new-password',
                    inputMode: 'text',
                    spellCheck: false,
                    name: 'confirmPassword',
                    autoCapitalize: 'none',
                    autoCorrect: 'off'
                }}
            />

            {form.submitError && (
                <p className='text-xs text-danger-soft-foreground' role='status' aria-live='polite'>
                    {form.submitError}
                </p>
            )}

            <div className='flex flex-wrap justify-end gap-2'>
                <Button
                    type='button'
                    variant='secondary'
                    size='sm'
                    onPress={handleCancel}
                >
                    Cancel
                </Button>
                <Button
                    type='submit'
                    variant='primary'
                    size='sm'
                    isPending={form.submitting}
                    isDisabled={form.submitting}
                >
                    {hasPassword ? 'Change Password' : 'Set Password'}
                </Button>
            </div>
        </form>
    );
};

export default PasswordChangeForm;
