import useTeamInvitationData from './use-team-invitation-data';
import { teamInvitationCopy } from '@/modules/team/i18n/errors';
import type { InviteButtonState } from '@/modules/team/contracts/invite';
import { ErrorSurface } from '@/shared/contracts/errors';
import { isAccessDeniedError, reportError } from '@/shared/errors/core/report-error';
import { fieldChecks } from '@/shared/forms/field-checks';
import { runAction } from '@/shared/ui/actions/run-action';
import { createPromiseToastOptions } from '@/shared/ui/utils/toast-options';
import { teamInvitationRoutes } from '@volt/contracts/modules/team/routes';
import { useForm } from '@pollium/readable-react/forms/useForm';
import { useMutation } from '@pollium/readable-react/query/useMutation';
import { useState, useEffect, useCallback, useRef } from 'react';
import { sileo } from 'sileo';

const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const CANCEL_INVITATION_TOAST_OPTIONS = createPromiseToastOptions({
    loading: 'Cancelling invitation...',
    success: 'Invitation cancelled',
    error: 'Failed to cancel invitation'
});

export default function useInvitePanel() {
    const [buttonState, setButtonState] = useState<InviteButtonState>('idle');
    const [cancelingId, setCancelingId] = useState<string | null>(null);
    const buttonResetTimeoutReference = useRef<number | null>(null);

    const { invitations, isLoading: loadingInvitations, teamId } = useTeamInvitationData();

    // Both are on the invitations' branch, so their answers refresh the pending list.
    const sendInvitation = useMutation(teamInvitationRoutes.send);
    const cancelInvitation = useMutation(teamInvitationRoutes.remove);

    const clearButtonResetTimeout = useCallback(() => {
        if (buttonResetTimeoutReference.current === null) {
            return;
        }

        window.clearTimeout(buttonResetTimeoutReference.current);
        buttonResetTimeoutReference.current = null;
    }, []);

    const scheduleButtonReset = useCallback((delayInMilliseconds: number) => {
        clearButtonResetTimeout();
        buttonResetTimeoutReference.current = window.setTimeout(() => {
            setButtonState('idle');
            buttonResetTimeoutReference.current = null;
        }, delayInMilliseconds);
    }, [clearButtonResetTimeout]);

    useEffect(() => {
        return () => {
            clearButtonResetTimeout();
        };
    }, [clearButtonResetTimeout]);

    const flashButton = useCallback((state: InviteButtonState, delayInMilliseconds: number) => {
        setButtonState(state);
        scheduleButtonReset(delayInMilliseconds);
    }, [scheduleButtonReset]);

    const form = useForm({
        initial: { email: '' },
        copy: teamInvitationCopy,
        validate: ({ email }) => {
            const normalized = email.trim().toLowerCase();
            return fieldChecks({
                email: (!normalized && 'Enter an email address')
                    || (!EMAIL_SHAPE.test(normalized) && 'Enter a valid email address')
                    || (invitations.some((invitation) => invitation.email.toLowerCase() === normalized) && 'Invitation already exists')
            });
        },
        submit: ({ email }) => sendInvitation.run({ path: { teamId: teamId ?? undefined }, body: { email: email.trim().toLowerCase() } }),
        onDone: (invitation) => {
            sileo.success({ title: 'Invitation sent', description: `Invitation sent to ${invitation.email}` });
            form.reset();
            flashButton('success', 2500);
        },
        onFail: (error) => {
            if (isAccessDeniedError(error)) {
                reportError(error, {
                    surface: ErrorSurface.Toast,
                    fallbackTitle: 'You do not have permission to send invitations',
                    copy: teamInvitationCopy
                });
            }

            flashButton('error', 2000);
        }
    });

    const handleCancelInvitation = useCallback(async (invitationId: string) => {
        if (!teamId) {
            return;
        }

        setCancelingId(invitationId);
        try {
            await runAction({
                action: () => cancelInvitation.run({ path: { teamId, invitationId } }),
                toast: { ...CANCEL_INVITATION_TOAST_OPTIONS, copy: teamInvitationCopy }
            });
        } finally {
            setCancelingId(null);
        }
    }, [cancelInvitation, teamId]);

    return {
        emailField: form.field('email'),
        handleSubmit: form.handleSubmit,
        isSubmitting: form.submitting,
        buttonState,
        pendingInvitations: invitations,
        loadingInvitations,
        cancelingId,
        handleCancelInvitation
    };
}
