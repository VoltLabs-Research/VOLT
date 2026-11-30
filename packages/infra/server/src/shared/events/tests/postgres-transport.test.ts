import { afterAll, describe, expect, test, vi } from 'vitest';
import { readableConfig } from '@pollium/readable/app/config';
import { eventBus } from '@pollium/readable/events/EventBus';
import { PostgresTransport } from '@pollium/readable/events/PostgresTransport';
import { useTransport } from '@pollium/readable/events/transports';
import { useVoltApp } from '@tests/app';
import type { SceneArtifactBatchUpsertedArtifact } from '@shared/events/SceneArtifactBatchUpsertedPayload';

// Only with VOLT_TEST_DATABASE_URL: on SQLite every event stays in the process.
const url = process.env.VOLT_TEST_DATABASE_URL;

interface Envelope{
    event: string;
    payload: EventMap['scene-artifact.upserted'];
}

const artifact = (timestep: number): SceneArtifactBatchUpsertedArtifact => ({
    objectName: `trajectories/t/glb/${timestep}.glb`,
    trajectoryId: 't',
    sourceType: 'plugin-exposure',
    timestep,
    displayName: `Frame ${timestep}`,
    status: 'ready'
});

describe.skipIf(!url)('domain events on Postgres', () => {
    // The app names the channel.
    useVoltApp();
    const transports = url ? [0, 1, 2].map((index) => new PostgresTransport({
 url, applicationName: `volt-test-${index}` 
})) : [];

    afterAll(async () => {
        await Promise.all(transports.map((transport) => transport.close()));
    });

    test('an event too big for a notification reaches every other instance', async () => {
        const [publisher, ...others] = transports;
        useTransport(publisher!);

        const channel = `${readableConfig().name}:events`;
        const received = others.map(() => vi.fn<(message: string) => void>());
        await Promise.all(others.map((transport, index) => transport.subscribe(channel, received[index]!)));

        const payload: EventMap['scene-artifact.upserted'] = {
            teamId: 'team',
            trajectoryId: 't',
            artifacts: Array.from({ length: 200 }, (_, timestep) => artifact(timestep))
        };
        expect(Buffer.byteLength(JSON.stringify(payload))).toBeGreaterThan(7_000);

        eventBus.emit('scene-artifact.upserted', payload);

        for(const listener of received){
            await vi.waitFor(() => expect(listener).toHaveBeenCalledTimes(1), { timeout: 5_000 });
            const envelope = JSON.parse(listener.mock.calls[0]![0]) as Envelope;

            expect(envelope.event).toBe('scene-artifact.upserted');
            expect(envelope.payload).toEqual(payload);
        }
    });
});
