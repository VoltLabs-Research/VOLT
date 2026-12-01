import { eventBus } from '@pollium/readable/events/EventBus';
import SecretKey from '@modules/team/models/SecretKey';
import { assertCanGrantTeamRole } from '@modules/team/services/team/team-role-grants';
import {
    getTeamUsageAnalytics,
    getKeyUsageAnalytics
} from '@modules/team/services/secret-key/SecretKeyUsageAnalyticsQueries';
import { toKeyMetrics, toTeamMetrics } from '@modules/team/services/secret-key/SecretKeyUsageMetricsMapper';
import { resolvePublicFileUrl } from '@shared/services/FilesystemStorageService';
import { paginate, type Page } from '@shared/persistence/paginate';
import type { Paginated } from '@pollium/readable/http/responses';
import crypto from 'node:crypto';
import type { CreateSecretKeyInput } from '@volt/contracts/modules/team/http';
import { SecretKeyErrors } from '@volt/contracts/modules/team/errors';
import type { TeamRole } from '@volt/contracts/modules/team/access';

const MAX_KEYS_PER_TEAM = 500;
export const SECRET_KEY_PAGE = {
    defaultLimit: 50,
    maxLimit: 200
};
const DEFAULT_METRICS_DAYS = 30;

class SecretKeyService{
    // A key acts with the role it is given, so it gets no role above its creator's.
    async create(teamId: string, userId: string, actorRole: TeamRole, input: CreateSecretKeyInput): Promise<{
        secretKeyId: string;
        teamId: string;
        role: TeamRole;
        name: string;
        keyPrefix: string;
        secretKey: string;
        isActive: boolean;
        createdAt: Date;
    }>{
        const { role, name } = input;
        assertCanGrantTeamRole(actorRole, role);

        const secretKey = `vsk_${crypto.randomBytes(32).toString('hex')}`;
        const created = await SecretKey.create({
            team: teamId,
            role,
            name,
            keyPrefix: secretKey.slice(0, 14),
            keyHash: crypto.createHash('sha256').update(secretKey).digest('hex'),
            createdBy: userId,
            isActive: true
        }).save();

        eventBus.emit('secret-key.created', {
            secretKeyId: created.id,
            teamId,
            name: created.name,
            userId
        });

        return {
            secretKeyId: created.id,
            teamId,
            role,
            name: created.name,
            keyPrefix: created.keyPrefix,
            secretKey,
            isActive: created.isActive,
            createdAt: created.createdAt
        };
    }

    async current(authType: string | undefined, secretKeyId: string | undefined): Promise<Record<string, unknown>>{
        if(authType !== 'secret-key' || !secretKeyId){
            throw SecretKeyErrors.Required();
        }

        const secretKey = await SecretKey.findOneBy({ id: secretKeyId });
        if(!secretKey){
            throw SecretKeyErrors.NotFound();
        }

        return secretKey.toJSON();
    }

    async listByTeamId(teamId: string, page: Page): Promise<Paginated<Record<string, unknown>>>{
        const [secretKeys, total] = await SecretKey.findAndCount({
            where: { team: teamId },
            order: { createdAt: 'DESC' },
            skip: page.offset,
            take: page.limit,
            relations: { createdByRef: true }
        });

        const data = secretKeys.map((secretKey) => ({
            _id: secretKey.id,
            teamId: secretKey.team,
            role: secretKey.role,
            name: secretKey.name,
            keyPrefix: secretKey.keyPrefix,
            createdBy: !secretKey.createdByRef
                ? secretKey.createdBy
                : {
                    _id: secretKey.createdByRef.id,
                    firstName: secretKey.createdByRef.firstName,
                    lastName: secretKey.createdByRef.lastName,
                    email: secretKey.createdByRef.email,
                    avatar: resolvePublicFileUrl(secretKey.createdByRef.avatar) ?? secretKey.createdByRef.avatar,
                },
            isActive: secretKey.isActive,
            lastUsedAt: secretKey.lastUsedAt,
            createdAt: secretKey.createdAt,
            updatedAt: secretKey.updatedAt
        }));

        return paginate([data, total], page);
    }

    async revokeById(teamId: string, secretKeyId: string): Promise<{ _id: string; teamId: string; isActive: boolean; updatedAt: Date }>{
        const key = await SecretKey.findOneBy({ id: secretKeyId });
        if(!key || key.team !== teamId){
            throw SecretKeyErrors.NotFound();
        }

        const updated = await Object.assign(key, { isActive: false }).save();

        return {
            _id: updated.id,
            teamId,
            isActive: updated.isActive,
            updatedAt: updated.updatedAt
        };
    }

    async deleteById(teamId: string, secretKeyId: string, userId: string): Promise<void>{
        const key = await SecretKey.findOneBy({ id: secretKeyId });
        if(!key || key.team !== teamId){
            throw SecretKeyErrors.NotFound();
        }

        const deletedKeyId = key.id;
        const deletedKeyName = key.name;

        await key.remove();

        eventBus.emit('secret-key.deleted', {
            secretKeyId: deletedKeyId,
            teamId,
            userId,
            secretKeyName: deletedKeyName ?? ''
        });
    }

    async teamMetrics(teamId: string, days?: number): Promise<Record<string, unknown>>{
        const metrics = toTeamMetrics(await getTeamUsageAnalytics(teamId, days ?? DEFAULT_METRICS_DAYS));

        const allKeys = await SecretKey.find({
            where: { team: teamId },
            take: MAX_KEYS_PER_TEAM
        });

        const activeKeys = allKeys.filter((key) => key.isActive).length;
        const usageMap = new Map(metrics.perKey.map((perKey) => [perKey.secretKeyId, perKey]));

        const enrichedPerKey = allKeys.map((key) => {
            const usage = usageMap.get(key.id);
            return {
                secretKeyId: key.id,
                name: key.name,
                keyPrefix: key.keyPrefix,
                role: key.role,
                isActive: key.isActive,
                totalRequests: usage?.totalRequests || 0,
                successRequests: usage?.successRequests || 0,
                avgResponseTime: usage?.avgResponseTime || 0,
                lastRequestAt: usage?.lastRequestAt || key.lastUsedAt || null
            };
        });

        enrichedPerKey.sort((first, second) => second.totalRequests - first.totalRequests);

        return {
            ...metrics,
            totalKeys: allKeys.length,
            activeKeys,
            revokedKeys: allKeys.length - activeKeys,
            perKey: enrichedPerKey
        };
    }

    async keyUsage(teamId: string, secretKeyId: string, days?: number): Promise<Record<string, unknown>>{
        const secretKey = await SecretKey.findOneBy({ id: secretKeyId });
        if(!secretKey || secretKey.team !== teamId){
            throw SecretKeyErrors.NotFound();
        }

        return {
            key: {
                _id: secretKey.id,
                name: secretKey.name,
                keyPrefix: secretKey.keyPrefix,
                role: secretKey.role,
                isActive: secretKey.isActive,
                createdAt: secretKey.createdAt,
                lastUsedAt: secretKey.lastUsedAt || null
            },
            ...toKeyMetrics(await getKeyUsageAnalytics(secretKeyId, days ?? DEFAULT_METRICS_DAYS))
        };
    }
}

export default new SecretKeyService();
