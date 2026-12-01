import UserBadge from '../UserBadge';
import FormField from '@/shared/ui/components/FormField';
import { Button } from '@heroui/react';
import type { FormEventHandler } from 'react';
import type { SignInForm } from '../SignIn/sign-in-form';

interface RegisterStepProps {
    form: SignInForm;
    onSubmit: FormEventHandler<HTMLFormElement>;
    onBack: () => void;
}

const RegisterStep = ({
    form,
    onSubmit,
    onBack
}: RegisterStepProps) => (
    <div className='flex flex-col gap-6'>
        <UserBadge
            label='Signing up as'
            email={form.values.email}
            onChangeClick={onBack} />
        <form className='flex flex-col gap-4' onSubmit={onSubmit}>
            <FormField
                {...form.field('fullName')}
                label='Full name'
                placeholder='Full Name'
                inputProps={{
                    autoComplete: 'name',
                    inputMode: 'text',
                    spellCheck: false,
                    name: 'fullName'
                }}
            />
            <FormField
                {...form.field('password')}
                label='Password'
                type='password'
                placeholder='Password'
                inputProps={{
                    autoComplete: 'new-password',
                    inputMode: 'text',
                    spellCheck: false,
                    name: 'password',
                    autoCapitalize: 'none',
                    autoCorrect: 'off'
                }}
            />
            <FormField
                {...form.field('passwordConfirm')}
                label='Confirm password'
                type='password'
                placeholder='Confirm Password'
                inputProps={{
                    autoComplete: 'new-password',
                    inputMode: 'text',
                    spellCheck: false,
                    name: 'passwordConfirm',
                    autoCapitalize: 'none',
                    autoCorrect: 'off'
                }}
            />
            <Button
                type='submit'
                isPending={form.submitting}
                variant='primary'
                fullWidth>
                Create Account
            </Button>
            <Button
                variant='ghost'
                fullWidth
                onPress={onBack}>
                Back
            </Button>
        </form>
    </div>
);

export default RegisterStep;
