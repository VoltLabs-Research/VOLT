import { describe, expect, test } from 'vitest';
import { UpstreamError } from '@shared/errors/upstream-error';
import { isNoValidFramesError, isUnreadableStagedObjectError } from '@modules/trajectory/services/trajectory/trajectory-ingest-commit';
import { TeamClusterErrors } from '@volt/contracts/modules/cluster/errors';

// What TeamClusterDaemonClient throws when the daemon refuses with `code`.
const daemonRefusal = (code: string, status: number): UpstreamError => (
    new UpstreamError(TeamClusterErrors.DaemonRequestFailed(code), status)
);

describe('a trajectory ingest the daemon refuses', () => {
    test('reads an upload with no trajectory in it from the daemon\'s code', () => {
        const error = daemonRefusal('DaemonTrajectory::NoValidFrames', 422);

        expect(isNoValidFramesError(error)).toBe(true);
        expect(isUnreadableStagedObjectError(error)).toBe(false);
    });

    test('reads an unreadable staged file from the code, whatever its detail', () => {
        const error = daemonRefusal('DaemonTrajectory::StagedObjectUnreadable:frame:0.dump', 422);

        expect(isUnreadableStagedObjectError(error)).toBe(true);
        expect(isNoValidFramesError(error)).toBe(false);
    });

    test('leaves any other failure to the caller', () => {
        expect(isNoValidFramesError(daemonRefusal('Server::Internal', 500))).toBe(false);
        expect(isNoValidFramesError(new Error('No valid trajectory frames found in upload'))).toBe(false);
    });
});
