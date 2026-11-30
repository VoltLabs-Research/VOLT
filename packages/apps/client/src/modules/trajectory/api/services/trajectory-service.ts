import { readAtoms } from './atoms-binary-request';
import { trajectoryRoutes } from '@volt/contracts/modules/trajectory/routes';

export interface DownloadTrajectoryAnalysesInput {
    trajectoryId: string;
    filename?: string;
}

export interface DownloadTrajectoryInput {
    trajectoryId: string;
    filename?: string;
    archive?: boolean;
}

export interface GetAtomsInput {
    trajectoryId: string;
    analysisId?: string;
    timestep: number;
    page?: number;
    limit?: number;
}

export type AtomColumnDType = 'f32' | 'u32' | 'u16' | 'str' | 'i32';

export interface AtomColumnView {
    name: string;
    dtype: AtomColumnDType;
    values: Float32Array | Uint32Array | Uint16Array | Int32Array | string[];
}

export interface GetAtomsResponse {
    count: number;
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    propertyNames: string[];
    columns: AtomColumnView[];
    getColumn: (name: string) => AtomColumnView | undefined;
}

export interface AtomData {
    id: number;
    type: string | number;
    x: number;
    y: number;
    z: number;
    [key: string]: unknown;
}

// The public canvas service reads a trajectory's preview with these.
export interface GetPreviewInput {
    trajectoryId: string;
    frame?: number;
    quality?: 'low' | 'medium' | 'high';
}

export interface GetPreviewResponse {
    blob: Blob;
}

// The trajectory reads the canvas works from, behind its data access.
const trajectoryService = {
    getAtoms: (params: GetAtomsInput): Promise<GetAtomsResponse> => readAtoms(trajectoryRoutes.getAtoms, params)
};

export default trajectoryService;
