import { describe, expect, it } from 'vitest';
import { dropEnclosingComponent } from '@modules/plugin/services/exports/mesh-component-filter';

type Point = [number, number, number];

const BOX_TRIANGLES = 12;

// Each box is its own closed component of 8 vertices and 12 triangles.
const BOX_INDICES = [
    0, 2, 1, 0, 3, 2,
    4, 5, 6, 4, 6, 7,
    0, 1, 5, 0, 5, 4,
    3, 7, 6, 3, 6, 2,
    0, 4, 7, 0, 7, 3,
    1, 2, 6, 1, 6, 5
];

const buildMesh = (boxes: Array<[Point, Point]>): { positions: Float32Array; indices: Uint32Array } => {
    const positions: number[] = [];
    const indices: number[] = [];
    for (const [[x0, y0, z0], [x1, y1, z1]] of boxes) {
        const base = positions.length / 3;
        positions.push(
            x0, y0, z0,
            x1, y0, z0,
            x1, y1, z0,
            x0, y1, z0,
            x0, y0, z1,
            x1, y0, z1,
            x1, y1, z1,
            x0, y1, z1
        );
        indices.push(...BOX_INDICES.map((corner) => base + corner));
    }
    return {
        positions: new Float32Array(positions),
        indices: new Uint32Array(indices)
    };
};

const boundsOf = (positions: Float32Array): { min: number[]; max: number[] } => {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let offset = 0; offset < positions.length; offset += 3) {
        for (let axis = 0; axis < 3; axis += 1) {
            min[axis] = Math.min(min[axis], positions[offset + axis]);
            max[axis] = Math.max(max[axis], positions[offset + axis]);
        }
    }
    return {
        min,
        max
    };
};

const meshArgs = (mesh: { positions: Float32Array; indices: Uint32Array }): [Float32Array, Uint32Array] => [
    mesh.positions,
    mesh.indices
];

const maxIndex = (indices: Uint32Array): number => indices.reduce((highest, value) => Math.max(highest, value), -1);

// Shared scenarios; each test filters its own copy so none can see another's result.
const filterShellAroundVoid = () => dropEnclosingComponent(...meshArgs(buildMesh([
    [[0, 0, 0], [100, 100, 100]],
    [[40, 40, 40], [60, 60, 60]]
])));

const filterShellAroundDefects = () => dropEnclosingComponent(...meshArgs(buildMesh([
    [[0, 0, 0], [100, 100, 100]],
    [[10, 10, 10], [20, 20, 20]],
    [[50, 50, 50], [70, 70, 70]],
    [[80, 20, 20], [90, 30, 30]]
])));

describe('dropEnclosingComponent', () => {
    it('drops a shell that wraps a void', () => {
        const filtered = filterShellAroundVoid();

        expect(filtered.componentCount).toBe(2);
        expect(filtered.droppedTriangles).toBe(BOX_TRIANGLES);
        expect(filtered.indices.length).toBe(BOX_TRIANGLES * 3);
    });

    it('keeps exactly the inner void once the shell is gone', () => {
        const bounds = boundsOf(filterShellAroundVoid().positions);

        for (const value of bounds.min) expect(value).toBeCloseTo(40, 4);
        for (const value of bounds.max) expect(value).toBeCloseTo(60, 4);
    });

    it('does not leave the shell vertices dangling in the buffer', () => {
        const filtered = filterShellAroundVoid();

        expect(filtered.positions.length / 3).toBe(8);
        expect(maxIndex(filtered.indices)).toBe(7);
    });

    it('does not drop the larger of two separate voids, since neither encloses the other', () => {
        const mesh = buildMesh([
            [[10, 10, 10], [30, 30, 30]],
            [[60, 60, 60], [95, 95, 95]]
        ]);
        const filtered = dropEnclosingComponent(mesh.positions, mesh.indices);

        expect(filtered.componentCount).toBe(2);
        expect(filtered.droppedTriangles).toBe(0);
        expect(filtered.indices.length).toBe(mesh.indices.length);
    });

    it('never drops a lone component', () => {
        const mesh = buildMesh([[[0, 0, 0], [100, 100, 100]]]);
        const filtered = dropEnclosingComponent(mesh.positions, mesh.indices);

        expect(filtered.droppedTriangles).toBe(0);
        expect(filtered.indices.length).toBe(mesh.indices.length);
    });

    it('drops the shell and keeps every defect inside it', () => {
        const filtered = filterShellAroundDefects();

        expect(filtered.componentCount).toBe(4);
        expect(filtered.droppedTriangles).toBe(BOX_TRIANGLES);
        expect(filtered.indices.length).toBe(BOX_TRIANGLES * 3 * 3);
    });

    it('compacts the buffer to exactly the vertices still in use', () => {
        const filtered = filterShellAroundDefects();

        expect(filtered.positions.length / 3).toBe(24);
        expect(maxIndex(filtered.indices)).toBe(23);
    });

    it('removes only the outermost of nested shells', () => {
        const mesh = buildMesh([
            [[0, 0, 0], [100, 100, 100]],
            [[20, 20, 20], [80, 80, 80]],
            [[40, 40, 40], [60, 60, 60]]
        ]);
        const filtered = dropEnclosingComponent(mesh.positions, mesh.indices);
        const bounds = boundsOf(filtered.positions);

        expect(filtered.droppedTriangles).toBe(BOX_TRIANGLES);
        expect(bounds.min[0]).toBeCloseTo(20, 4);
        expect(bounds.max[0]).toBeCloseTo(80, 4);
    });
});
