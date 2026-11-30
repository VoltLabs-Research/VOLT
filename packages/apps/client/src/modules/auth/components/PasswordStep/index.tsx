import UserBadge from '../UserBadge';
import FormField from '@/shared/ui/components/FormField';
import { Button } from '@heroui/react';
import type { FormEventHandler } from 'react';
import type { SignInForm } from '../SignIn/sign-in-form';

interface PasswordStepProps {
    form: SignInForm;
    onSubmit: FormEventHandler<HTMLFormElement>;
    onBack: () => void;
}

const PasswordStep = ({ form, onSubmit, onBack }: PasswordStepProps) => (
    <div className='flex flex-col gap-6'>
        <UserBadge
            label='Logging in as'
            email={form.values.email}
            onChangeClick={onBack} />

        <form className='flex flex-col gap-4' onSubmit={onSubmit}>
            <FormField
                {...form.field('password')}
                label='Password'
                type='password'
                placeholder='Password'
                autoFocus
                inputProps={{
                    autoComplete: 'current-password',
                    inputMode: 'text',
                    spellCheck: false,
                    name: 'password',
                    autoCapitalize: 'none',
                    autoCorrect: 'off'
                }}
            />

            <Button
                type='submit'
                isPending={form.submitting}
                variant='primary'
                fullWidth
            >
                Sign In
            </Button>

            <Button
                variant='ghost'
                fullWidth
                onPress={onBack}
            >
                Back
            </Button>
        </form>
    </div>
);

export default PasswordStep;
