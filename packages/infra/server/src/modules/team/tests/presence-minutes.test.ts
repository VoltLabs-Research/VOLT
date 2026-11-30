import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import teamPresenceService from '@modules/team/services/team-member/TeamPresenceService';

describe('online minutes', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    });
    afterEach(() => vi.useRealTimers());

    it('are whole minutes, the rest carried to the next heartbeat and rounded when the user leaves', () => {
        teamPresenceService.attachConnection('c1', 'team', 'user');

        vi.advanceTimersByTime(40_000);
        expect(teamPresenceService.registerHeartbeat('c1', 'team')?.minutesToPersist).toBe(0);

        vi.advanceTimersByTime(40_000);
        expect(teamPresenceService.registerHeartbeat('c1', 'team')?.minutesToPersist).toBe(1);

        vi.advanceTimersByTime(130_000);
        expect(teamPresenceService.registerHeartbeat('c1', 'team')?.minutesToPersist).toBe(2);

        vi.advanceTimersByTime(20_000);
        expect(teamPresenceService.detachConnection('c1')?.minutesToPersist).toBe(1);
    });
});
