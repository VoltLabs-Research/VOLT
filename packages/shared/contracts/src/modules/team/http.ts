

import type { tags } from 'typia';
import type { PageQuery } from '@pollium/readable-contracts/http';
import type { EnabledModel, TeamInvitationStatus } from './domain';
import type { TeamRole } from './access';

export interface CreateTeamInput{
    name: string;
    description: string;
}

export interface UpdateTeamInput{
    name?: string;
    description?: string;
}

export interface JoinTeamByCodeInput{
    code: string;
}

export interface SetDefaultTeamInput{
    enabled: boolean;
}

export interface UpdateTeamMemberInput{
    role: TeamRole;
}

export interface SendTeamInvitationInput{
    email: string;
    role?: TeamRole;
}

export interface UpdateTeamInvitationInput{
    status?: TeamInvitationStatus;
    role?: TeamRole;
    email?: string;
}

export interface TeamInvitationStatusInput{
    status: 'accepted' | 'rejected';
}

export interface CreateSecretKeyInput{
    role: TeamRole;
    name: string;
}

export interface TeamAIIntegrationMutationInput{
    apiKey?: string;
    isEnabled?: boolean;
    defaultModel?: string;
    enabledModels?: EnabledModel[];
    metadata?: Record<string, unknown>;
}

// How many days back a secret key's usage is counted.
export interface SecretKeyUsageQuery{
    days?: number & tags.Type<'uint32'> & tags.Minimum<1>;
}

export interface TeamInvitationListQuery extends PageQuery{
    // Pending when not given.
    status?: TeamInvitationStatus;
}
