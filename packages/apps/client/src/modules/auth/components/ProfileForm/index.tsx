import { authCopy } from '@/modules/auth/i18n/errors';
import FormField from '@/shared/ui/components/FormField';
import { authRoutes } from '@volt/contracts/modules/auth/routes';
import { useForm } from '@pollium/readable-react/forms/useForm';

import { AlertCircle, CheckCircle2, LoaderCircle } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

enum ProfileSaveState {
    Idle = 'idle',
    Saved = 'saved',
    Error = 'error'
}

export interface ProfileValues {
    fullName: string;
    email: string;
}

interface ProfileFormProps {
    initialValues: ProfileValues;
    hideEmail?: boolean;
}

const AUTO_SAVE_DELAY = 1000;

const sameProfile = (a: ProfileValues, b: ProfileValues | null): boolean => (
    b !== null && a.fullName === b.fullName && a.email === b.email
);

// Saves a second after the last edit. The account it saves refreshes the signed-in user, which
// hands the same values back as initialValues.
const ProfileForm = ({
    initialValues,
    hideEmail = false
}: ProfileFormProps) => {
    const [saveState, setSaveState] = useState(ProfileSaveState.Idle);
    const savedRef = useRef(initialValues);
    // What failed to save is tried again only after the next edit.
    const failedRef = useRef<ProfileValues | null>(null);

    const form = useForm(authRoutes.updateMyAccount, {
        initial: initialValues,
        copy: authCopy,
        onDone: (_account, values) => {
            savedRef.current = { fullName: values.fullName ?? '', email: values.email ?? '' };
            failedRef.current = null;
            setSaveState(ProfileSaveState.Saved);
        },
        onFail: (_error, values) => {
            failedRef.current = { fullName: values.fullName ?? '', email: values.email ?? '' };
            setSaveState(ProfileSaveState.Error);
        }
    });
    const { reset, handleSubmit, submitting } = form;
    const current: ProfileValues = { fullName: form.values.fullName ?? '', email: form.values.email ?? '' };

    // Only a change made elsewhere starts the form over; the refresh after its own save does not.
    useEffect(() => {
        if (sameProfile(initialValues, savedRef.current)) return;

        savedRef.current = initialValues;
        failedRef.current = null;
        reset(initialValues);
        setSaveState(ProfileSaveState.Idle);
        // reset is the form's own, new on every render.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [initialValues]);

    // An edit made while a save is on its way is saved once that one lands.
    useEffect(() => {
        if (submitting || sameProfile(current, savedRef.current) || sameProfile(current, failedRef.current)) return;

        setSaveState(ProfileSaveState.Idle);
        const timer = setTimeout(() => handleSubmit(), AUTO_SAVE_DELAY);

        return () => clearTimeout(timer);
        // The values start a save; handleSubmit is new on every render.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [current.fullName, current.email, submitting]);

    let saveFeedback = null;

    if (submitting) {
        saveFeedback = (
            <div className='flex items-center gap-1.5 text-xs text-muted' role='status' aria-live='polite' aria-atomic='true'>
                <LoaderCircle size={14} className='animate-spin' aria-hidden='true' />
                <span>Saving changes...</span>
            </div>
        );
    } else if (saveState === ProfileSaveState.Saved) {
        saveFeedback = (
            <div className='flex items-center gap-1.5 text-xs text-muted' role='status' aria-live='polite' aria-atomic='true'>
                <CheckCircle2 size={14} aria-hidden='true' />
                <span>Changes saved</span>
            </div>
        );
    } else if (saveState === ProfileSaveState.Error) {
        saveFeedback = (
            <div className='flex items-center gap-1.5 text-xs text-danger-soft-foreground' role='alert' aria-live='assertive' aria-atomic='true'>
                <AlertCircle size={14} aria-hidden='true' />
                <span>{form.submitError ?? 'Could not save changes.'} We will retry after your next edit.</span>
            </div>
        );
    }

    return (
        <form
            className='flex flex-col gap-4'
            onSubmit={(event) => event.preventDefault()}
            noValidate
        >
            <FormField
                {...form.field('fullName')}
                label='Full Name'
                placeholder='Enter your full name'
                inputProps={{
                    autoComplete: 'name',
                    inputMode: 'text',
                    spellCheck: false,
                    name: 'fullName'
                }}
            />
            {!hideEmail && (
                <FormField
                    {...form.field('email')}
                    label='Email'
                    type='email'
                    placeholder='Enter your email'
                    inputProps={{
                        autoComplete: 'email',
                        inputMode: 'email',
                        spellCheck: false,
                        name: 'email',
                        autoCapitalize: 'none',
                        autoCorrect: 'off'
                    }}
                />
            )}

            {saveFeedback}
        </form>
    );
};

export default ProfileForm;
