import { ErrorCodes } from '@core/constants/error-codes';
import SimulationCell from '@modules/simulation-cell/models/SimulationCell';
import ApplicationError from '@shared/errors/ApplicationError';
import type {
    GetSimulationCellByTrajectoryInput,
    GetSimulationCellByTrajectoryOutput
} from '@shared/contracts/operations/GetSimulationCellByTrajectory';
import type { SimulationCellDims, SimulationCellGeometry } from '@volt/contracts/modules/simulation-cell/domain';
import type { SimulationCellProps } from '@shared/contracts/types/SimulationCell';
import type { PersistedOutput } from '@shared/persistence/PersistedEntity';
import { paginate, type Page } from '@shared/persistence/paginate';
import type { Paginated } from '@pollium/readable/http/responses';
import type { DeepPartial, FindManyOptions, FindOptionsWhere } from 'typeorm';

interface ListSimulationCellsInput {
    teamId: string;
    trajectoryId?: string;
    timestep?: string;
}

export const SIMULATION_CELL_PAGE = {
    defaultLimit: 10,
    maxLimit: 500
};

const TRAJECTORY_REFERENCE_OPTIONS = {
    relations: { trajectoryRef: true },
    select: {
        trajectoryRef: {
            id: true,
            name: true
        }
    }
} satisfies FindManyOptions<SimulationCell>;

const toSimulationCellView = (cell: SimulationCell): PersistedOutput<SimulationCellProps> => ({
    _id: cell.id,
    boundingBox: cell.boundingBox as SimulationCellDims,
    geometry: cell.geometry as SimulationCellGeometry,
    team: cell.team,
    trajectory: cell.trajectoryRef
        ? {
            _id: cell.trajectoryRef.id,
            name: cell.trajectoryRef.name
        }
        : cell.trajectory,
    timestep: cell.timestep,
    createdAt: cell.createdAt,
    updatedAt: cell.updatedAt
});

const toInsertableSimulationCell = (item: Partial<SimulationCellProps>): DeepPartial<SimulationCell> => ({
    boundingBox: item.boundingBox ?? null,
    geometry: item.geometry ?? null,
    team: item.team,
    trajectory: typeof item.trajectory === 'string' ? item.trajectory : item.trajectory?._id,
    timestep: item.timestep
});

class SimulationCellService{
    async list(input: ListSimulationCellsInput, page: Page): Promise<Paginated<PersistedOutput<SimulationCellProps>>>{
        const where: FindOptionsWhere<SimulationCell> = { team: input.teamId };

        if(input.trajectoryId){
            where.trajectory = input.trajectoryId;
        }

        if(input.timestep !== undefined){
            where.timestep = Number(input.timestep);
        }

        const [cells, total] = await SimulationCell.findAndCount({
            where,
            ...TRAJECTORY_REFERENCE_OPTIONS,
            take: page.limit,
            skip: page.offset
        });

        return paginate([cells.map(toSimulationCellView), total], page);
    }

    async getByTrajectory(input: GetSimulationCellByTrajectoryInput): Promise<GetSimulationCellByTrajectoryOutput>{
        const baseWhere: FindOptionsWhere<SimulationCell> = {
            team: input.teamId,
            trajectory: input.trajectoryId
        };

        if(input.timestep !== undefined){
            const exactMatch = await SimulationCell.findOne({
                where: {
                    ...baseWhere,
                    timestep: input.timestep
                },
                ...TRAJECTORY_REFERENCE_OPTIONS
            });

            if(exactMatch){
                return toSimulationCellView(exactMatch);
            }
        }

        const fallback = await SimulationCell.findOne({
            where: baseWhere,
            order: { timestep: 'DESC' },
            ...TRAJECTORY_REFERENCE_OPTIONS
        });

        return fallback ? toSimulationCellView(fallback) : null;
    }

    // A cell is reached only through the team it belongs to.
    async getById(teamId: string, simulationCellId: string): Promise<PersistedOutput<SimulationCellProps>>{
        const simulationCell = await SimulationCell.findOne({
            where: {
                id: simulationCellId,
                team: teamId
            },
            ...TRAJECTORY_REFERENCE_OPTIONS
        });

        if(!simulationCell){
            throw ApplicationError.notFound(
                ErrorCodes.SIMULATION_CELL_NOT_FOUND,
                'SimulationCell not found'
            );
        }

        return toSimulationCellView(simulationCell);
    }
}

export const insertSimulationCells = async (
    items: Array<Partial<SimulationCellProps>>
): Promise<Array<{ _id: string }>> => {
    if(items.length === 0){
        return [];
    }

    const inserted = await SimulationCell.save(SimulationCell.create(items.map(toInsertableSimulationCell)));
    return inserted.map((cell) => ({ _id: cell.id }));
};

export default new SimulationCellService();
