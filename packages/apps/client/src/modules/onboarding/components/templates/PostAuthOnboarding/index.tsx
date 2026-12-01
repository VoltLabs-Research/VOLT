import {
    getClusterOnboardingRedirectPath,
    resolvePostAuthDestination
} from '@/modules/auth/services/post-auth-destination-storage';
import { useTeamClusters } from '@/modules/cluster/hooks/team-cluster/queries';
import { hasUsableTeamCluster } from '@/modules/cluster/utils/is-team-cluster-usable';
import { useCurrentUser } from '@/modules/auth/hooks/use-current-user';
import useUserSessionActions from '@/modules/auth/hooks/use-user-session-actions';
import OnboardingLayout from '@/modules/onboarding/components/templates/OnboardingLayout';
import useTeamData from '@/modules/team/hooks/team/use-team-data';
import { upsertLoadedTeam } from '@/modules/team/hooks/team/queries';
import { teamCopy } from '@/modules/team/i18n/errors';
import { teamRoutes } from '@volt/contracts/modules/team/routes';
import { useMutation } from '@pollium/readable-react/query/useMutation';
import { switchSelectedTeam } from '@/modules/team/store/team/use-team-store';
import { ErrorSurface } from '@/shared/contracts/errors';
import { reportError } from '@/shared/errors/core/report-error';
import FormField from '@/shared/ui/components/FormField';
import { Button, Skeleton } from '@heroui/react';
import { sileo } from 'sileo';
import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import type { FormEvent } from 'react';

const PostAuthOnboarding = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const next = resolvePostAuthDestination({
        queryNext: new URLSearchParams(location.search).get('next')
    });
    const user = useCurrentUser();

    const [teamName, setTeamName] = useState(user ? `${user.firstName} ${user.lastName}'s team` : 'My team');
    const [nameError, setNameError] = useState<string | undefined>();
    const [isSubmitting, setIsSubmitting] = useState(false);
    const { handleSettingsClick, handleSignOut, isSigningOut } = useUserSessionActions();

    const createTeam = useMutation(teamRoutes.create, { onSuccess: upsertLoadedTeam });
    const { teams, isTeamsLoading, selectedTeamId } = useTeamData();

    const teamClustersQuery = useTeamClusters(selectedTeamId);
    const clustersLoaded = teamClustersQuery.data !== null;
    const hasConnectedCluster = hasUsableTeamCluster(teamClustersQuery.data?.items ?? []);
    const isClustersLoading = teamClustersQuery.loading && !clustersLoaded && Boolean(selectedTeamId);
    const isLoading = isTeamsLoading || isClustersLoading;
    const hasTeam = teams.length > 0 || Boolean(selectedTeamId);
    const clusterDestination = getClusterOnboardingRedirectPath(next);

    if (teamClustersQuery.error && !clustersLoaded && selectedTeamId) {
        throw teamClustersQuery.error;
    }

    if (!isLoading && (!selectedTeamId || clustersLoaded) && hasTeam) {
        return <Navigate to={hasConnectedCluster ? next : clusterDestination} replace />;
    }

    const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();

        if (!teamName.trim()) {
            setNameError('Team name is required');
            return;
        }

        setIsSubmitting(true);

        try {
            const newTeam = await createTeam.run({
                body: { name: teamName.trim(), description: '' }
            });

            sileo.success({
                title: 'Team created',
                description: `"${newTeam.name}" is ready.`
            });

            switchSelectedTeam(newTeam._id);
            navigate(clusterDestination, { replace: true });
        } catch (err: unknown) {
            reportError(err, {
                surface: ErrorSurface.Toast,
                fallbackTitle: 'Team creation failed',
                fallbackDescription: 'Could not create team. Please try again.',
                copy: teamCopy
            });
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <OnboardingLayout
            onSettingsClick={handleSettingsClick}
            onSignOut={handleSignOut}
            isSigningOut={isSigningOut}
        >
            {isLoading ? (
                // The team step as it loads: its heading and description over the name field and the button.
                <div className='flex w-full max-w-sm flex-col gap-8' role='status' aria-label='Loading onboarding'>
                    <div className='flex flex-col gap-2'>
                        <span className='flex h-9 items-center'>
                            <Skeleton className='h-7 w-[86%] rounded-md' />
                        </span>
                        <span className='flex h-6 items-center'>
                            <Skeleton className='h-3.5 w-full rounded-md' />
                        </span>
                        <span className='flex h-6 items-center'>
                            <Skeleton className='h-3.5 w-[64%] rounded-md' />
                        </span>
                    </div>
                    <div className='flex flex-col gap-4'>
                        <div className='flex flex-col gap-2'>
                            <span className='flex h-5 items-center'>
                                <Skeleton className='h-3 w-20 rounded-md' />
                            </span>
                            <Skeleton className='h-10 w-full rounded-xl' />
                        </div>
                        <Skeleton className='h-11 w-full rounded-full' />
                    </div>
                </div>
            ) : (
                <div className='flex w-full max-w-sm flex-col gap-8'>
                    <header className='flex flex-col gap-2'>
                        <h1 className='heading-reveal text-3xl font-semibold tracking-[-0.03em] text-foreground'>
                            Let&apos;s create a team for you!
                        </h1>
                        <p className='text-base text-muted'>
                            Invite other users to collaborate or join existing teams. You&apos;ll have the option to create new teams later.
                        </p>
                    </header>

                    <form className='flex flex-col gap-4' onSubmit={handleSubmit}>
                        <FormField
                            label='Team name'
                            placeholder='e.g., Research Lab'
                            value={teamName}
                            errorMessage={nameError}
                            onChange={(value) => {
                                setTeamName(value);
                                if (nameError) {
                                    setNameError(undefined);
                                }
                            }}
                        />

                        <Button
                            variant='primary'
                            size='lg'
                            fullWidth
                            type='submit'
                            isPending={isSubmitting}
                        >
                            Create Team & Continue
                        </Button>
                    </form>
                </div>
            )}
        </OnboardingLayout>
    );
};

export default PostAuthOnboarding;
