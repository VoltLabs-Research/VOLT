import Trajectory from '@modules/trajectory/models/Trajectory';
import TrajectoryCloneJob from '@modules/trajectory/models/TrajectoryCloneJob';
import TeamCluster from '@modules/cluster/models/TeamCluster';
import { createTrajectoryCloneJobStats } from '@modules/trajectory/contracts/trajectory-clone-job';

import storagePlacementService from '@modules/cluster/services/storage/StoragePlacementService';
import teamClusterSelectionService from '@modules/cluster/services/team-cluster/TeamClusterSelectionService';
import trajectoryCloneCoordinator from '@modules/trajectory/services/TrajectoryCloneCoordinator';
import trajectoryCloneRunner from '@modules/trajectory/services/trajectory/TrajectoryCloneRunner';
import trajectoryAccessGuard from '@modules/trajectory/services/trajectory/TrajectoryAccessGuard';
import { getTrajectoryFrames } from '@modules/trajectory/services/trajectory/TrajectoryReader';
import { replaceTrajectoryFrames } from '@modules/trajectory/services/trajectory/TrajectoryFrameStore';
import SimulationCell from '@modules/simulation-cell/models/SimulationCell';
import { insertSimulationCells } from '@modules/simulation-cell/services/SimulationCellService';

import { eventBus } from '@pollium/readable/events/EventBus';
import { resolveEffectiveCapabilitiesFromRoleConfig } from '@shared/utilities/cluster-capabilities';
import { TeamClusterStatus } from '@volt/contracts/modules/cluster/domain';
import { TrajectoryStatus } from '@shared/contracts/types/Trajectory';

import type { TrajectoryFrame } from '@shared/contracts/types/Trajectory';
import type {
    CloneTrajectoryInput,
    CloneTrajectoryOutput
} from '@modules/trajectory/services/TrajectoryServiceTypes';
import { TeamClusterErrors } from '@volt/contracts/modules/cluster/errors';

const resolveDestinationStorageClusterId = async (teamId: string, requestedClusterId?: string): Promise<string> => {
    if (!requestedClusterId) {
        return teamClusterSelectionService.resolveStorageClusterId(teamId);
    }

    const requestedCluster = await TeamCluster.findOneBy({ id: requestedClusterId });
    if (!requestedCluster || requestedCluster.team !== teamId) {
        throw TeamClusterErrors.NotFound();
    }

    if (requestedCluster.status !== TeamClusterStatus.Connected) {
        throw TeamClusterErrors.StorageClusterRequired();
    }

    if (resolveEffectiveCapabilitiesFromRoleConfig(requestedCluster.roleConfig).acceptsStorageWrites) {
        return requestedCluster.id;
    }

    return teamClusterSelectionService.resolveStorageClusterId(teamId, undefined, requestedCluster.id);
};

// A frame's simulation cell is a row of its trajectory's, so the clone gets its own copies: pointing at
// the source's left the clone without a cell (read by trajectory) and with one the source could delete.
const withClonedSimulationCells = async (
    sourceTrajectoryId: string,
    destination: Trajectory,
    frames: TrajectoryFrame[]
): Promise<TrajectoryFrame[]> => {
    const sourceCells = await SimulationCell.findBy({ trajectory: sourceTrajectoryId });
    if (sourceCells.length === 0) return frames;

    const copies = await insertSimulationCells(sourceCells.map((cell) => ({
        boundingBox: cell.boundingBox ?? undefined,
        geometry: cell.geometry ?? undefined,
        team: destination.team,
        trajectory: destination.id,
        timestep: cell.timestep
    })));
    const copyOf = new Map(sourceCells.map((cell, index) => [cell.id, copies[index]._id]));
    const cellIdOf = (cell: TrajectoryFrame['simulationCell']): string | undefined => (
        typeof cell === 'string' ? cell : cell?._id
    );

    return frames.map((frame) => {
        const cellId = cellIdOf(frame.simulationCell);
        return {
            ...frame,
            simulationCell: cellId ? copyOf.get(cellId) : undefined
        };
    });
};

export const cloneTrajectory = async (input: CloneTrajectoryInput): Promise<CloneTrajectoryOutput> => {
    const source = await trajectoryAccessGuard.assertReadable(input.sourceTrajectoryId, input.userId);
    const destinationClusterId = await resolveDestinationStorageClusterId(input.teamId, input.targetClusterId);
    const sourceFrames = await getTrajectoryFrames(source.id);
    const now = new Date();

    const destinationTrajectory = await Trajectory.create({
        name: source.name,
        team: input.teamId,
        folder: null,
        storageClusterId: destinationClusterId,
        createdBy: input.userId,
        status: TrajectoryStatus.Processing,
        stats: { ...source.stats },
        hasPreview: false,
        // A private trajectory's copy stays private.
        isPublic: source.isPublic,
        updatedAt: now,
        createdAt: now
    }).save();

    if (sourceFrames.length > 0) {
        await replaceTrajectoryFrames(destinationTrajectory.id, await withClonedSimulationCells(source.id, destinationTrajectory, sourceFrames));
    }

    await storagePlacementService.ensurePlacement('trajectory', destinationTrajectory.id);

    const job = await TrajectoryCloneJob.create({
        team: input.teamId,
        sourceTrajectoryId: source.id,
        destinationTrajectoryId: destinationTrajectory.id,
        sourceClusterId: source.storageClusterId,
        destinationClusterId,
        requestedBy: input.userId,
        stats: createTrajectoryCloneJobStats({ totalFrames: sourceFrames.length })
    }).save();

    await trajectoryCloneCoordinator.publishJobProjection(job);
    trajectoryCloneRunner.kick(1);

    eventBus.emit('trajectory.created', {
        trajectoryId: destinationTrajectory.id,
        trajectoryName: destinationTrajectory.name,
        teamId: input.teamId,
        userId: input.userId
    });

    return {
        trajectoryId: destinationTrajectory.id,
        jobId: job.id,
        sourceTrajectoryId: source.id,
        destinationClusterId
    };
};
