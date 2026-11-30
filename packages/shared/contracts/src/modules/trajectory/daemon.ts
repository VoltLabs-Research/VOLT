import type { SimulationCellGeometry } from '../simulation-cell/domain';

// Results of the trajectory.native.* commands in DaemonCommand.

export interface NativeSimulationCell{
    boundingBox: {
        width: number;
        height: number;
        length: number;
    };
    geometry: SimulationCellGeometry;
}

export interface NativeFrameMetadata{
    timestep: number;
    natoms: number;
    headers: string[];
    simulationCell: NativeSimulationCell;
}

export interface NativeAtomRow{
    id: number;
    type: number;
    x: number;
    y: number;
    z: number;
    [property: string]: number;
}

export interface NativeAtomsPage{
    atoms: NativeAtomRow[];
    totalAtoms: number;
    nativeProperties: string[];
    // Present when an analysis was requested: its per-atom properties, aligned with atoms.
    analysisPropertyNames?: string[];
    analysisAtoms?: Record<string, unknown>[];
}

export type NativeAtomColumnDType = 'u32' | 'u16' | 'i32' | 'f32';

// One property for every atom of the page, as the little-endian bytes of its typed array.
export interface NativeAtomColumn{
    name: string;
    dtype: NativeAtomColumnDType;
    bytes: Uint8Array;
}

// The page asked for with `layout: 'columnar'`: id, type, x, y and z, then each native property,
// as binary columns instead of one object per atom, so it crosses the reverse channel as raw
// bytes. A daemon that predates the layout ignores the request and answers a NativeAtomsPage.
export interface NativeColumnarAtomsPage{
    layout: 'columnar';
    atomCount: number;
    totalAtoms: number;
    nativeProperties: string[];
    columns: NativeAtomColumn[];
    analysisPropertyNames?: string[];
    analysisAtoms?: Record<string, unknown>[];
}

export type NativeAtomsPageResponse = NativeAtomsPage | NativeColumnarAtomsPage;

export const isColumnarAtomsPage = (page: NativeAtomsPageResponse): page is NativeColumnarAtomsPage => (
    (page as NativeColumnarAtomsPage).layout === 'columnar'
);

export interface NativeFilterPreview{
    mask: Uint8Array;
    matchCount: number;
    totalAtoms: number;
}
