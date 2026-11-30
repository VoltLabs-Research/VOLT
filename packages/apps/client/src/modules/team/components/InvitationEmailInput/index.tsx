import { InviteButton } from '../InviteButton';
import type { InviteButtonState } from '@/modules/team/contracts/invite';
import FormField from '@/shared/ui/components/FormField';
import type { FieldBinding } from '@pollium/readable-react/forms/useForm';
import type { FormEvent } from 'react';

interface InvitationEmailInputProps {
    field: FieldBinding<string>;
    onSubmit: (event: FormEvent<HTMLFormElement>) => void;
    isSubmitting: boolean;
    buttonState: InviteButtonState;
    disabled?: boolean;
}

export const InvitationEmailInput = ({
    field,
    onSubmit,
    isSubmitting,
    buttonState,
    disabled = false
}: InvitationEmailInputProps) => (
    <form className='flex items-end gap-2 p-4 border-b border-border' onSubmit={onSubmit} noValidate>
        <FormField
            {...field}
            autoFocus
            type='email'
            label='Invite by email'
            placeholder='Add people by email...'
            disabled={isSubmitting || disabled}
        />
        <InviteButton
            state={buttonState}
            isLoading={isSubmitting}
            disabled={disabled}
            type='submit'
        />
    </form>
);
