import type { BaseEntity, Ref } from '../../shared/base';
import type { User } from '../auth/domain';
import type { AIProvider } from '../ai/domain';

export interface Team extends BaseEntity{
    name: string;
    description: string | null;
    owner: User;
    inviteCode: string | null;
}

export interface TeamRole extends BaseEntity{
    team: string;
    name: string;
    permissions: string[];
    isSystem: boolean;
}

export interface TeamMember extends BaseEntity{
    team: string;
    user: string;
    role: string;
    joinedAt: string;
}

export interface TeamMemberRole{
    _id: string;
    name: string;
    permissions: string[];
    isSystem: boolean;
}

// A row of the members page: user and role come populated, with the member's content counts.
export interface TeamMemberStats extends BaseEntity{
    team: string;
    user: User;
    role: TeamMemberRole;
    joinedAt: string;
    trajectoriesCount: number;
    analysesCount: number;
    whiteboardsCount: number;
}

export enum TeamInvitationStatus{
    Pending = 'pending',
    Accepted = 'accepted',
    Rejected = 'rejected'
}

export interface TeamInvitation extends BaseEntity{
    team: string;
    invitedBy: string;
    invitedUser: Ref<User> | null;
    email: string;
    token: string;
    role: string;
    expiresAt: string;
    acceptedAt: string | null;
    status: TeamInvitationStatus;
}

export interface TeamInvitationTeam{
    _id: string;
    name: string;
}

export interface TeamInvitationInviter{
    _id: string;
    firstName: string;
    lastName: string;
}

// What the invited user sees before answering: the team and the inviter by name.
export interface TeamInvitationDetails extends Omit<TeamInvitation, 'team' | 'invitedBy'>{
    team: TeamInvitationTeam;
    invitedBy: TeamInvitationInviter;
}

export interface JoinTeamResponse{
    teamId: string;
}

export interface PreviewJoinTeamResponse{
    teamId: string;
    teamName: string;
    ownerName: string;
    isAlreadyMember: boolean;
}

export interface CheckInvitePermissionResponse{
    canInvite: boolean;
}

export interface GetMyTeamPermissionsResponse{
    permissions: string[];
}

export interface SetDefaultTeamResponse{
    defaultTeam: string | null;
    autoJoinNewMembers: boolean;
}

export interface SecretKeyCreator{
    _id: string;
    firstName: string;
    lastName: string;
    email: string;
    avatar: string | null;
}

export interface SecretKey extends BaseEntity{
    teamId: string;
    roleId: string;
    roleName: string;
    name: string;
    keyPrefix: string;
    createdBy: Ref<SecretKeyCreator>;
    isActive: boolean;
    lastUsedAt: string | null;
}

export interface CreateSecretKeyResponse{
    secretKeyId: string;
    teamId: string;
    roleId: string;
    name: string;
    keyPrefix: string;
    secretKey: string;
    isActive: boolean;
    createdAt: string;
}

export interface RevokeSecretKeyResponse{
    _id: string;
    teamId: string;
    isActive: boolean;
    updatedAt: string;
}

export interface CurrentSecretKeyResponse{
    _id: string;
    team: string;
    role: string;
    createdBy: string;
    name: string;
    keyPrefix: string;
    isActive: boolean;
    lastUsedAt: string | null;
    createdAt: string;
    updatedAt: string;
}

export interface SecretKeyEndpointStat{
    method: string;
    path: string;
    count: number;
    avgResponseTime: number;
    successRate: number;
}

export interface SecretKeyStatusCodeStat{
    code: number;
    count: number;
}

export interface SecretKeyPerKeyMetric{
    secretKeyId: string;
    name: string;
    keyPrefix: string;
    roleName: string;
    isActive: boolean;
    totalRequests: number;
    successRequests: number;
    avgResponseTime: number;
    lastRequestAt: string | null;
}

export interface SecretKeyTeamUsageOverview{
    totalRequests: number;
    successRate: number;
    avgResponseTime: number;
}

export interface SecretKeyTeamDailySeries{
    labels: string[];
    total: number[];
    byKey: Record<string, number[]>;
}

export interface TeamUsageMetrics{
    overview: SecretKeyTeamUsageOverview;
    totalKeys: number;
    activeKeys: number;
    revokedKeys: number;
    perKey: SecretKeyPerKeyMetric[];
    daily: SecretKeyTeamDailySeries;
    topEndpoints: SecretKeyEndpointStat[];
}

export interface KeyUsageMetricsKeySummary{
    _id: string;
    name: string;
    keyPrefix: string;
    roleName: string;
    isActive: boolean;
    createdAt: string;
    lastUsedAt: string | null;
}

export interface KeyUsageMetricsStats{
    totalRequests: number;
    requests24h: number;
    requests7d: number;
    successRate: number;
    avgResponseTime: number;
    peakHour: string;
}

export interface KeyUsageMetricsSeries{
    labels: string[];
    data: number[];
}

export interface KeyUsageMetricsRequest{
    method: string;
    path: string;
    statusCode: number;
    responseTime: number;
    ip: string;
    createdAt: string;
}

export interface KeyUsageMetrics{
    key: KeyUsageMetricsKeySummary;
    stats: KeyUsageMetricsStats;
    hourly: KeyUsageMetricsSeries;
    daily: KeyUsageMetricsSeries;
    endpoints: SecretKeyEndpointStat[];
    statusDistribution: SecretKeyStatusCodeStat[];
    recentRequests: KeyUsageMetricsRequest[];
}

export interface TeamAIModelMetadata{
    id: string;
    name: string;
}

export type EnabledModel = TeamAIModelMetadata;

export interface TeamAIIntegration extends BaseEntity{
    teamId: string;
    provider: AIProvider;
    providerName: string;
    isEnabled: boolean;
    defaultModel?: string;
    enabledModels: TeamAIModelMetadata[];
    metadata: Record<string, unknown>;
    hasApiKey: boolean;
    createdBy: string;
}

export interface TeamAIProviderCatalogItem{
    id: string;
    name: string;
    description: string;
}

export interface TeamAIProviderModels{
    provider: AIProvider;
    providerName: string;
    defaultModel?: string;
    metadata?: Record<string, unknown>;
    models: TeamAIModelMetadata[];
}

export interface TeamAIModelListItem extends TeamAIModelMetadata{
    provider: AIProvider;
    providerName: string;
    isDefault: boolean;
}

export interface GetTeamAIIntegrationsResponse{
    teamId: string;
    integrations: TeamAIIntegration[];
    providers: TeamAIProviderCatalogItem[];
}

export interface GetTeamAIIntegrationModelsResponse{
    teamId: string;
    providers: TeamAIProviderModels[];
    models: TeamAIModelListItem[];
}

export interface TeamAIIntegrationMutationResponse{
    integration: TeamAIIntegration;
}
