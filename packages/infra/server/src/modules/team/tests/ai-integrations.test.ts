import { describe, expect, test } from 'vitest';
import { request } from '@pollium/readable/testing/request';
import { useVoltApp } from '@tests/app';
import { createTeam, createUser } from '@tests/fixtures';
import { teamAIIntegrationRoutes } from '@volt/contracts/modules/team/routes';

describe('team AI integrations', () => {
    const ctx = useVoltApp();

    test('offer their default model when no model is enabled besides it', async () => {
        const owner = await createUser();
        const team = await createTeam(owner.id);

        const created = await request(ctx.app, teamAIIntegrationRoutes.createByProvider, {
            as: owner.id,
            params: {
                teamId: team.id,
                provider: 'ollama'
            },
            body: {
                defaultModel: 'llama3.2',
                metadata: { baseUrl: 'http://127.0.0.1:11434/api' }
            }
        });
        expect(created.status).toBe(201);

        const res = await request(ctx.app, teamAIIntegrationRoutes.listModels, {
            as: owner.id,
            params: { teamId: team.id }
        });

        expect(res.status).toBe(200);
        expect(res.data().providers[0].models).toEqual([{
 id: 'llama3.2', name: 'llama3.2' 
}]);
        expect(res.data().models).toEqual([expect.objectContaining({
            id: 'llama3.2',
            provider: 'ollama',
            isDefault: true
        })]);
    });

    test('list the default once when it is among the enabled models', async () => {
        const owner = await createUser();
        const team = await createTeam(owner.id);

        await request(ctx.app, teamAIIntegrationRoutes.createByProvider, {
            as: owner.id,
            params: {
                teamId: team.id,
                provider: 'ollama'
            },
            body: {
                defaultModel: 'llama3.2',
                enabledModels: [{
 id: 'llama3.2', name: 'Llama 3.2' 
}, {
 id: 'qwen3', name: 'Qwen 3' 
}]
            }
        });

        const res = await request(ctx.app, teamAIIntegrationRoutes.listModels, {
            as: owner.id,
            params: { teamId: team.id }
        });

        expect(res.data().providers[0].models.map((model: { id: string }) => model.id)).toEqual(['llama3.2', 'qwen3']);
    });
});
