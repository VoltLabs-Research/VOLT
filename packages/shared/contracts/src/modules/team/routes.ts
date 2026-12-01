import { get, post, patch, put, del } from '@pollium/readable-contracts/routing';
import type { PageOf } from '@pollium/readable-contracts/http';
import type {
    CreateTeamInput,
    UpdateTeamInput,
    SetDefaultTeamInput,
    UpdateTeamMemberInput,
    CreateTeamRoleInput,
    UpdateTeamRoleInput,
    SendTeamInvitationInput,
    UpdateTeamInvitationInput,
    TeamInvitationStatusInput,
    CreateSecretKeyInput,
    TeamAIIntegrationMutationInput,
    SecretKeyUsageQuery,
    TeamInvitationListQuery
} from './http';
import type {
    Team,
    JoinTeamResponse,
    PreviewJoinTeamResponse,
    CheckInvitePermissionResponse,
    GetMyTeamPermissionsResponse,
    SetDefaultTeamResponse,
    TeamMember,
    TeamMemberStats,
    TeamRole,
    TeamInvitation,
    TeamInvitationDetails,
    CreateSecretKeyResponse,
    SecretKey,
    RevokeSecretKeyResponse,
    CurrentSecretKeyResponse,
    TeamUsageMetrics,
    KeyUsageMetrics,
    GetTeamAIIntegrationsResponse,
    GetTeamAIIntegrationModelsResponse,
    TeamAIIntegrationMutationResponse
} from './domain';

export const teamRoutes = {
    
    previewJoinByCode: get<PreviewJoinTeamResponse>('/api/teams/invite-codes/:code'),
    joinByCode: post<void, JoinTeamResponse>('/api/teams/invite-codes/:code/memberships'),
    listUserTeams: get<Team[]>('/api/teams'),
    create: post<CreateTeamInput, Team>('/api/teams'),

    
    getById: get<Team>('/api/teams/:teamId'),
    updateById: patch<UpdateTeamInput, Team>('/api/teams/:teamId'),
    remove: del('/api/teams/:teamId'),
    setDefaultForNewUsers: put<SetDefaultTeamInput, SetDefaultTeamResponse>('/api/teams/:teamId/default-membership'),
    checkInvitePermission: get<CheckInvitePermissionResponse>('/api/teams/:teamId/invite-permission'),
    generateInviteCode: post<void, Team>('/api/teams/:teamId/invite-codes'),
    deleteInviteCode: del('/api/teams/:teamId/invite-codes'),

    
    getMyPermissions: get<GetMyTeamPermissionsResponse>('/api/teams/:teamId/self/permissions'),
    leave: del('/api/teams/:teamId/self/membership')
} as const;

export const teamMemberRoutes = {
    list: get<PageOf<TeamMemberStats>>('/api/teams/:teamId/members'),
    get: get<TeamMember>('/api/teams/:teamId/members/:teamMemberId'),
    update: patch<UpdateTeamMemberInput, TeamMember>('/api/teams/:teamId/members/:teamMemberId'),
    remove: del('/api/teams/:teamId/members/:teamMemberId')
} as const;

export const teamRoleRoutes = {
    list: get<PageOf<TeamRole>>('/api/teams/:teamId/roles'),
    create: post<CreateTeamRoleInput, TeamRole>('/api/teams/:teamId/roles'),
    remove: del('/api/teams/:teamId/roles/:roleId'),
    get: get<TeamRole>('/api/teams/:teamId/roles/:roleId'),
    update: patch<UpdateTeamRoleInput, TeamRole>('/api/teams/:teamId/roles/:roleId')
} as const;

export const teamInvitationRoutes = {
    send: post<SendTeamInvitationInput, TeamInvitation>('/api/teams/:teamId/invitations'),
    list: get<PageOf<TeamInvitation>, TeamInvitationListQuery>('/api/teams/:teamId/invitations'),
    remove: del('/api/teams/:teamId/invitations/:invitationId'),
    update: patch<UpdateTeamInvitationInput, TeamInvitation>('/api/teams/:teamId/invitations/:invitationId'),
    updateStatus: patch<TeamInvitationStatusInput, void>('/api/teams/:teamId/invitations/:invitationId/status'),

    
    getByIdPublic: get<TeamInvitationDetails>('/api/teams/invitations/:invitationId'),
    updateStatusPublic: patch<TeamInvitationStatusInput, void>('/api/teams/invitations/:invitationId/status')
} as const;

export const secretKeyRoutes = {
    
    current: get<CurrentSecretKeyResponse>('/api/teams/secret-keys/me'),

    
    teamMetrics: get<TeamUsageMetrics, SecretKeyUsageQuery>('/api/teams/:teamId/secret-keys/metrics'),
    keyUsage: get<KeyUsageMetrics, SecretKeyUsageQuery>('/api/teams/:teamId/secret-keys/:secretKeyId/usage'),
    list: get<PageOf<SecretKey>>('/api/teams/:teamId/secret-keys'),
    create: post<CreateSecretKeyInput, CreateSecretKeyResponse>('/api/teams/:teamId/secret-keys'),
    revokeById: post<void, RevokeSecretKeyResponse>('/api/teams/:teamId/secret-keys/:secretKeyId/revocations'),
    deleteById: del('/api/teams/:teamId/secret-keys/:secretKeyId')
} as const;

export const teamAIIntegrationRoutes = {
    listModels: get<GetTeamAIIntegrationModelsResponse>('/api/teams/:teamId/ai-integrations/models'),
    list: get<GetTeamAIIntegrationsResponse>('/api/teams/:teamId/ai-integrations'),
    createByProvider: post<TeamAIIntegrationMutationInput, TeamAIIntegrationMutationResponse>('/api/teams/:teamId/ai-integrations/:provider'),
    updateByProvider: patch<TeamAIIntegrationMutationInput, TeamAIIntegrationMutationResponse>('/api/teams/:teamId/ai-integrations/:provider'),
    deleteByProvider: del('/api/teams/:teamId/ai-integrations/:provider')
} as const;
