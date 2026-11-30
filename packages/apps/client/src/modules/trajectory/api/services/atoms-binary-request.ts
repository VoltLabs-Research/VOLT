import { canvasRoute } from '@/modules/canvas/api/access/use-canvas-access-store';
import { decodeAtomsBinary } from '@/modules/trajectory/utils/decode-atoms-binary';
import { call } from '@pollium/readable-react/http/call';
import { trajectoryRoutes } from '@volt/contracts/modules/trajectory/routes';
import type { Endpoint } from '@pollium/readable-contracts/routing';
import type { GetAtomsInput, GetAtomsResponse } from '@/modules/trajectory/api/services/trajectory-service';

type AtomsEndpoint = typeof trajectoryRoutes.getAtoms | typeof trajectoryRoutes.canvasAtoms;

// The answer is a column buffer that carries its own paging ahead of the columns.
export const readAtoms = async (endpoint: AtomsEndpoint, params: GetAtomsInput): Promise<GetAtomsResponse> => {
    const buffer = await call(endpoint as Endpoint<never, void>, {
        path: {
            trajectoryId: params.trajectoryId,
            timestep: params.timestep
        },
        query: {
            ...(params.page !== undefined ? { page: params.page } : {}),
            ...(params.limit !== undefined ? { limit: params.limit } : {}),
            ...(params.analysisId ? { analysisId: params.analysisId } : {})
        },
        as: 'arrayBuffer',
        timeoutMs: 0
    });

    return decodeAtomsBinary(buffer);
};

// A frame's atoms as the canvas reads them: through the public route when it was opened from a link.
export const readCanvasAtoms = (params: GetAtomsInput): Promise<GetAtomsResponse> => {
    return readAtoms(canvasRoute(trajectoryRoutes.getAtoms, trajectoryRoutes.canvasAtoms), params);
};
