import FormField from '@/shared/ui/components/FormField';
import GoogleIcon from '@/modules/auth/components/icons/GoogleIcon';
import MicrosoftIcon from '@/modules/auth/components/icons/MicrosoftIcon';
import { Button } from '@heroui/react';
import { Github } from 'lucide-react';
import type { FormEventHandler, ReactNode } from 'react';
import type { OAuthProviderId } from '@volt/contracts/modules/auth/domain';
import type { SignInForm } from '../SignIn/sign-in-form';

interface OAuthProvider {
    key: OAuthProviderId;
    label: string;
    icon: ReactNode;
}

interface EmailStepProps {
    form: SignInForm;
    onSubmit: FormEventHandler<HTMLFormElement>;
    onOAuth: (provider: OAuthProviderId) => void;
    availableProviders: OAuthProviderId[];
}

const oauthProviders: OAuthProvider[] = [{
    key: 'github',
    label: 'GitHub',
    icon: <Github size={20} />
}, {
    key: 'google',
    label: 'Google',
    icon: <GoogleIcon />
}, {
    key: 'microsoft',
    label: 'Microsoft',
    icon: <MicrosoftIcon />
}];

const EmailStep = ({ form, onSubmit, onOAuth, availableProviders }: EmailStepProps) => {
    const visibleProviders = oauthProviders.filter((provider) => availableProviders.includes(provider.key));

    return (
    <div className='flex flex-col gap-8'>
        {visibleProviders.length > 0 && (
            <div className='flex flex-col gap-3'>
                {visibleProviders.map(({ key, label, icon }) => (
                    <Button
                        key={key}
                        variant='outline'
                        fullWidth
                        onPress={() => onOAuth(key)}>
                        {icon}
                        Continue with {label}
                    </Button>
                ))}
            </div>
        )}

        <form className='flex flex-col gap-4' onSubmit={onSubmit}>
            <FormField
                {...form.field('email')}
                label='Email address'
                type='email'
                placeholder='name@example.com'
                autoFocus
                inputProps={{
                    autoComplete: 'email',
                    inputMode: 'email',
                    spellCheck: false,
                    name: 'email',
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
                Continue with Email
            </Button>
        </form>
    </div>
    );
};

export default EmailStep;
