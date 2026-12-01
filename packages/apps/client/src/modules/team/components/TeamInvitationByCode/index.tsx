import { Button } from '@heroui/react';
import {
    TeamInvitationActions,
    TeamInvitationCard,
    TeamInvitationDetailItem,
    TeamInvitationDetails,
    TeamInvitationHeading,
    TeamInvitationStateCard
} from '@/modules/team/components/TeamInvitationShared';
import {
    clearPostAuthDestination,
    getOnboardingRedirectPath,
    resolvePostAuthDestination
} from '@/modules/auth/services/post-auth-destination-storage';
import { refreshSocketSession } from '@/modules/socket/services/socket-auth-session';
import { teamCopy } from '@/modules/team/i18n/errors';
import { enterJoinedTeam } from '@/modules/team/store/team/use-team-store';
import { ErrorSurface } from '@/shared/contracts/errors';
import { isApiError, reportError } from '@/shared/errors/core/report-error';
import { teamRoutes } from '@volt/contracts/modules/team/routes';
import { useMutation } from '@pollium/readable-react/query/useMutation';
import { useQuery } from '@pollium/readable-react/query/useQuery';
import type { ErrorCode } from '@pollium/readable-contracts/errors';
import type { TeamErrors } from '@volt/contracts/modules/team/errors';
import { useCallback, useMemo, useState } from 'react';
import { useLocation, useParams, useNavigate } from 'react-router-dom';

const ALREADY_MEMBER: ErrorCode<typeof TeamErrors> = 'Team::AlreadyMember';
const INVITE_CODE_LENGTH = 5;
const INVALID_INVITE = 'This invite link is invalid or has expired.';

const TeamInvitationByCodeTemplate = () => {
    const { code } = useParams<{ code: string }>();
    const navigate = useNavigate();
    const location = useLocation();
    const joinByCodeMutation = useMutation(teamRoutes.joinByCode);
    const [joinErrorMessage, setJoinErrorMessage] = useState<string | null>(null);
    const [joinedAlready, setJoinedAlready] = useState(false);
    const normalizedCode = code?.trim().toUpperCase() ?? '';
    const nextDestination = resolvePostAuthDestination({
        queryNext: new URLSearchParams(location.search).get('next')
    });
    const previewQuery = useQuery(
        teamRoutes.previewJoinByCode,
        normalizedCode.length === INVITE_CODE_LENGTH ? { path: { code: normalizedCode } } : null
    );
    const preview = previewQuery.data;

    const handleNavigateToNextDestination = useCallback(() => {
        clearPostAuthDestination();
        navigate(getOnboardingRedirectPath(nextDestination));
    }, [navigate, nextDestination]);

    const handleJoinTeam = useCallback(async () => {
        if (!normalizedCode) {
            return;
        }

        setJoinErrorMessage(null);
        setJoinedAlready(false);

        try {
            const result = await joinByCodeMutation.run({ path: { code: normalizedCode } });

            enterJoinedTeam(result.teamId);
            await refreshSocketSession();
            clearPostAuthDestination();

            navigate(getOnboardingRedirectPath(nextDestination), { replace: true });
        } catch (error: unknown) {
            if (isApiError(error) && error.code === ALREADY_MEMBER) {
                setJoinedAlready(true);
                setJoinErrorMessage('You are already a member of this team. You can continue to your dashboard.');
                return;
            }

            const friendlyMessage = reportError(error, {
                surface: ErrorSurface.Silent,
                fallbackTitle: INVALID_INVITE,
                copy: teamCopy
            }).title;

            setJoinErrorMessage(friendlyMessage || INVALID_INVITE);
        }
    }, [joinByCodeMutation, navigate, nextDestination, normalizedCode]);

    const previewErrorMessage = useMemo(() => {
        if (!normalizedCode) {
            return 'Invalid invitation link.';
        }

        // No code has another length, so there is nothing to look up, and nothing to join.
        if (normalizedCode.length !== INVITE_CODE_LENGTH) {
            return INVALID_INVITE;
        }

        if (!previewQuery.error) {
            return null;
        }

        return reportError(previewQuery.error, {
            surface: ErrorSurface.Silent,
            fallbackTitle: INVALID_INVITE,
            copy: teamCopy
        }).title;
    }, [normalizedCode, previewQuery.error]);

    const isAlreadyMember = Boolean(preview?.isAlreadyMember) || joinedAlready;
    const hasError = !isAlreadyMember && Boolean(!normalizedCode || previewErrorMessage || joinErrorMessage);
    const isPreviewing = normalizedCode.length === INVITE_CODE_LENGTH && previewQuery.data === null && !previewQuery.error;
    const isPreparing = isPreviewing || (!isAlreadyMember && !hasError && joinByCodeMutation.loading);

    if (isPreparing) {
        const isJoining = joinByCodeMutation.loading;

        return (
            <TeamInvitationStateCard
                title={isJoining ? 'Joining team...' : 'Reviewing invite...'}
                description={isJoining
                    ? 'We are confirming your membership and preparing your workspace.'
                    : 'We are checking the invite details before you join the team.'}
            />
        );
    }

    if (isAlreadyMember) {
        return (
            <TeamInvitationCard>
                <TeamInvitationHeading
                    title='You are already in this team'
                    description={joinErrorMessage || 'You already have access to this team. Continue to your dashboard when you are ready.'}
                />
                {preview && (
                    <TeamInvitationDetails>
                        <TeamInvitationDetailItem label='Team' value={preview.teamName} />
                        <TeamInvitationDetailItem label='Owner' value={preview.ownerName} />
                    </TeamInvitationDetails>
                )}
                <Button
                    variant='primary'
                    size='sm'
                    className='self-start'
                    onPress={handleNavigateToNextDestination}
                >
                    Go to Dashboard
                </Button>
            </TeamInvitationCard>
        );
    }

    if (hasError) {
        // The domain copy is a bare clause; it ends a sentence here, before the advice.
        const reason = joinErrorMessage || previewErrorMessage || INVALID_INVITE;
        const sentence = /[.!?]$/.test(reason) ? reason : `${reason}.`;

        return (
            <TeamInvitationStateCard
                title='Could not join this team'
                description={`${sentence} Please ask for a new invite link or try again later.`}
                action={(
                    <Button
                        variant='primary'
                        size='sm'
                        onPress={handleNavigateToNextDestination}
                    >
                        Back to Dashboard
                    </Button>
                )}
            />
        );
    }

    return (
        <TeamInvitationCard>
            <TeamInvitationHeading
                title='Join this team?'
                description='Review the invite details below, then confirm to join this workspace.'
            />
            {preview && (
                <TeamInvitationDetails>
                    <TeamInvitationDetailItem label='Team' value={preview.teamName} />
                    <TeamInvitationDetailItem label='Owner' value={preview.ownerName} />
                    <TeamInvitationDetailItem label='Invite code' value={normalizedCode} valueClassName='font-mono tracking-[0.18em]' />
                </TeamInvitationDetails>
            )}
            <TeamInvitationActions>
                <Button variant='secondary' fullWidth onPress={handleNavigateToNextDestination}>
                    Cancel
                </Button>
                <Button
                    variant='primary'
                    fullWidth
                    onPress={handleJoinTeam}
                >
                    Join Team
                </Button>
            </TeamInvitationActions>
        </TeamInvitationCard>
    );
};

export default TeamInvitationByCodeTemplate;
