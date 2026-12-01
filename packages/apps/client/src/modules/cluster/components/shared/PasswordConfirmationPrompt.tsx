import FormField from '@/shared/ui/components/FormField';

interface PasswordConfirmationPromptProps {
    description: string;
    password: string;
    error?: string;
    onPasswordChange: (password: string) => void;
}

const PasswordConfirmationPrompt = ({
    description,
    password,
    error,
    onPasswordChange
}: PasswordConfirmationPromptProps) => (
    <>
        <p className='text-sm text-muted'>
            {description}
        </p>
        <FormField
            label='Password'
            type='password'
            value={password}
            errorMessage={error}
            onChange={(value) => onPasswordChange(value)}
        />
    </>
);

export default PasswordConfirmationPrompt;
