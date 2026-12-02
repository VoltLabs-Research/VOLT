import { describe, expect, it } from 'vitest';
import { clipMeshToPeriodicCell } from '@modules/plugin/services/exports/mesh-periodic-clipping';
import { separateCapVertices } from '@modules/plugin/services/exports/mesh-exporter';
import type { MeshDomain } from '@shared/contracts/types/workflow-exposure';

type Point = [number, number, number];

// Every box in these tests is 4 x 4 x 4, so whatever survives clipping must still enclose 64.
const BOX_VOLUME = 64;

const buildBox = (
    [x0, y0, z0]: Point,
    [x1, y1, z1]: Point
): { positions: Float32Array; indices: Uint32Array } => ({
    positions: new Float32Array([
        x0, y0, z0,
        x1, y0, z0,
        x1, y1, z0,
        x0, y1, z0,
        x0, y0, z1,
        x1, y0, z1,
        x1, y1, z1,
        x0, y1, z1
    ]),
    indices: new Uint32Array([
        0, 2, 1, 0, 3, 2,
        4, 5, 6, 4, 6, 7,
        0, 1, 5, 0, 5, 4,
        3, 7, 6, 3, 6, 2,
        0, 4, 7, 0, 7, 3,
        1, 2, 6, 1, 6, 5
    ])
});

const signedVolume = (positions: Float32Array, indices: Uint32Array): number => {
    let total = 0;
    for (let offset = 0; offset + 2 < indices.length; offset += 3) {
        const a = indices[offset] * 3;
        const b = indices[offset + 1] * 3;
        const c = indices[offset + 2] * 3;
        const crossX = positions[b + 1] * positions[c + 2] - positions[b + 2] * positions[c + 1];
        const crossY = positions[b + 2] * positions[c] - positions[b] * positions[c + 2];
        const crossZ = positions[b] * positions[c + 1] - positions[b + 1] * positions[c];
        total += positions[a] * crossX + positions[a + 1] * crossY + positions[a + 2] * crossZ;
    }
    return total / 6;
};

// An edge is open when it is not walked once in each direction by its two triangles.
const countOpenEdges = (indices: Uint32Array): number => {
    const balance = new Map<string, number>();
    for (let offset = 0; offset + 2 < indices.length; offset += 3) {
        const triangle = [indices[offset], indices[offset + 1], indices[offset + 2]];
        for (let corner = 0; corner < 3; corner += 1) {
            const from = triangle[corner];
            const to = triangle[(corner + 1) % 3];
            const key = from < to ? `${from}:${to}` : `${to}:${from}`;
            balance.set(key, (balance.get(key) ?? 0) + (from < to ? 1 : -1));
        }
    }
    return [...balance.values()].filter((value) => value !== 0).length;
};

const countDuplicateDirectedEdges = (indices: Uint32Array): number => {
    const seen = new Set<string>();
    let duplicates = 0;
    for (let offset = 0; offset + 2 < indices.length; offset += 3) {
        const triangle = [indices[offset], indices[offset + 1], indices[offset + 2]];
        for (let corner = 0; corner < 3; corner += 1) {
            const key = `${triangle[corner]}:${triangle[(corner + 1) % 3]}`;
            if (seen.has(key)) {
                duplicates += 1;
            } else {
                seen.add(key);
            }
        }
    }
    return duplicates;
};

// Extent of the mesh in reduced (cell) coordinates, where the cell spans [0, 1] on each axis.
const reducedExtent = (positions: Float32Array, cell: MeshDomain): { min: number[]; max: number[] } => {
    const m = cell.matrix.flat();
    const determinant = m[0] * (m[4] * m[8] - m[5] * m[7])
        - m[3] * (m[1] * m[8] - m[2] * m[7])
        + m[6] * (m[1] * m[5] - m[2] * m[4]);
    const d = 1 / determinant;
    const inverse = [
        (m[4] * m[8] - m[5] * m[7]) * d,
        (m[2] * m[7] - m[1] * m[8]) * d,
        (m[1] * m[5] - m[2] * m[4]) * d,
        (m[5] * m[6] - m[3] * m[8]) * d,
        (m[0] * m[8] - m[2] * m[6]) * d,
        (m[2] * m[3] - m[0] * m[5]) * d,
        (m[3] * m[7] - m[4] * m[6]) * d,
        (m[1] * m[6] - m[0] * m[7]) * d,
        (m[0] * m[4] - m[1] * m[3]) * d
    ];

    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let offset = 0; offset < positions.length; offset += 3) {
        const x = positions[offset] - cell.origin[0];
        const y = positions[offset + 1] - cell.origin[1];
        const z = positions[offset + 2] - cell.origin[2];
        const reduced = [
            inverse[0] * x + inverse[3] * y + inverse[6] * z,
            inverse[1] * x + inverse[4] * y + inverse[7] * z,
            inverse[2] * x + inverse[5] * y + inverse[8] * z
        ];
        for (let dim = 0; dim < 3; dim += 1) {
            min[dim] = Math.min(min[dim], reduced[dim]);
            max[dim] = Math.max(max[dim], reduced[dim]);
        }
    }
    return {
        min,
        max
    };
};

const expectInsideCell = (positions: Float32Array, cell: MeshDomain): void => {
    const extent = reducedExtent(positions, cell);
    for (const value of extent.min) expect(value).toBeGreaterThanOrEqual(-1e-6);
    for (const value of extent.max) expect(value).toBeLessThanOrEqual(1 + 1e-6);
};

const orthorhombicCell = (size: number, pbc: [boolean, boolean, boolean]): MeshDomain => ({
    matrix: [
        [size, 0, 0],
        [0, size, 0],
        [0, 0, size]
    ],
    origin: [0, 0, 0],
    pbc
});

const PERIODIC_CELL = orthorhombicCell(10, [true, true, true]);

const clipBox = (min: Point, max: Point, cell = PERIODIC_CELL, generateCaps?: boolean) => {
    const box = buildBox(min, max);
    return clipMeshToPeriodicCell(
        box.positions,
        box.indices,
        cell,
        generateCaps === undefined ? undefined : { generateCaps }
    );
};

// Crosses the +x face of the cell once.
const clipBoxAcrossOneFace = () => clipBox([8, 3, 3], [12, 7, 7]);

// Same tolerance the clipping was written against: relative 1e-4, absolute below magnitude 1.
const expectApproximately = (actual: number, expected: number, tolerance = 1e-4): void => {
    expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tolerance * Math.max(1, Math.abs(expected)));
};

const expectBoxVolume = (positions: Float32Array, indices: Uint32Array): void => {
    expectApproximately(signedVolume(positions, indices), BOX_VOLUME);
};

// The exporter gives cap triangles vertices of their own so they can carry a different color.
const separateClippedBox = () => {
    const clipped = clipBoxAcrossOneFace()!;
    return {
        clipped,
        separated: separateCapVertices(clipped.positions, clipped.indices, clipped.surfaceTriangleCount)
    };
};

const WHITE = [1, 1, 1, 1];
const OVITO_CAP_LAVENDER = [0.8, 0.8, 1, 1];

describe('clipMeshToPeriodicCell', () => {
    it('keeps the triangles of a surface that does not touch the cell boundary, without caps', () => {
        const clipped = clipBox([3, 3, 3], [7, 7, 7]);

        expect(clipped).not.toBeNull();
        expect(clipped!.surfaceTriangleCount).toBe(12);
        expect(clipped!.capTriangleCount).toBe(0);
    });

    it('does not change the volume of an interior surface', () => {
        const clipped = clipBox([3, 3, 3], [7, 7, 7]);

        expectBoxVolume(clipped!.positions, clipped!.indices);
    });

    it('cuts a surface that crosses the boundary and caps the cut', () => {
        const clipped = clipBoxAcrossOneFace();

        expect(clipped).not.toBeNull();
        expect(clipped!.surfaceTriangleCount).toBeGreaterThan(12);
        expect(clipped!.capTriangleCount).toBeGreaterThan(0);
    });

    it('leaves no vertex outside the cell after clipping', () => {
        expectInsideCell(clipBoxAcrossOneFace()!.positions, PERIODIC_CELL);
    });

    it('closes the cut with caps, so the enclosed volume is preserved', () => {
        const clipped = clipBoxAcrossOneFace()!;

        expectBoxVolume(clipped.positions, clipped.indices);
    });

    it('returns a closed mesh, with every directed edge paired once', () => {
        expect(countOpenEdges(clipBoxAcrossOneFace()!.indices)).toBe(0);
    });

    it('contains the surface but leaves it open when generateCaps is false', () => {
        const clipped = clipBox([8, 3, 3], [12, 7, 7], PERIODIC_CELL, false);

        expect(clipped).not.toBeNull();
        expect(clipped!.capTriangleCount).toBe(0);
        expect(countOpenEdges(clipped!.indices)).toBeGreaterThan(0);
    });

    it('keeps a surface that crosses two faces at once inside the cell', () => {
        const clipped = clipBox([8, 8, 3], [12, 12, 7]);

        expect(clipped).not.toBeNull();
        expectInsideCell(clipped!.positions, PERIODIC_CELL);
    });

    it('leaves a non-planar opening open instead of filling it wrongly', () => {
        // The opening bends around the cell edge where the two faces meet.
        expect(clipBox([8, 8, 3], [12, 12, 7])!.capTriangleCount).toBe(0);
    });

    it('does not duplicate any directed edge when crossing two faces', () => {
        expect(countDuplicateDirectedEdges(clipBox([8, 8, 3], [12, 12, 7])!.indices)).toBe(0);
    });

    it('respects a triclinic cell and preserves the volume', () => {
        const cell: MeshDomain = {
            matrix: [
                [10, 0, 0],
                [2, 10, 0],
                [1, 1.5, 10]
            ],
            origin: [-5, -5, -5],
            pbc: [true, true, true]
        };
        const clipped = clipBox([3, -2, -2], [7, 2, 2], cell);

        expect(clipped).not.toBeNull();
        expectInsideCell(clipped!.positions, cell);
        expectBoxVolume(clipped!.positions, clipped!.indices);
        expect(countOpenEdges(clipped!.indices)).toBe(0);
    });

    it('rewrites nothing when no direction is periodic', () => {
        expect(clipBox([8, 3, 3], [12, 7, 7], orthorhombicCell(10, [false, false, false]))).toBeNull();
    });

    it('ignores a degenerate cell instead of breaking the export', () => {
        const degenerate: MeshDomain = {
            matrix: [
                [10, 0, 0],
                [0, 0, 0],
                [0, 0, 10]
            ],
            origin: [0, 0, 0],
            pbc: [true, true, true]
        };

        expect(clipBox([8, 3, 3], [12, 7, 7], degenerate)).toBeNull();
    });

    it('separating the caps adds one vertex of its own per cap index', () => {
        const { clipped, separated } = separateClippedBox();
        const expectedVertices = clipped.positions.length / 3 + clipped.capTriangleCount * 3;

        expect(separated.positions.length / 3).toBe(expectedVertices);
        expect(separated.colors.length / 4).toBe(expectedVertices);
        expect(separated.indices.length).toBe(clipped.indices.length);
    });

    it('separating the caps does not move any point of the geometry', () => {
        const { clipped, separated } = separateClippedBox();

        for (let offset = 0; offset < separated.indices.length; offset += 1) {
            const before = clipped.indices[offset] * 3;
            const after = separated.indices[offset] * 3;
            for (let axis = 0; axis < 3; axis += 1) {
                expect(Math.abs(separated.positions[after + axis] - clipped.positions[before + axis])).toBeLessThanOrEqual(1e-6);
            }
        }
    });

    it('separating the caps colors the surface white and the caps OVITO lavender, with no bleeding between them', () => {
        const { clipped, separated } = separateClippedBox();
        const colorOf = (vertex: number): number[] => Array.from(separated.colors.subarray(vertex * 4, vertex * 4 + 4));
        const surfaceIndexCount = clipped.surfaceTriangleCount * 3;

        expect(clipped.capTriangleCount).toBeGreaterThan(0);
        for (let offset = 0; offset < separated.indices.length; offset += 1) {
            const expected = offset < surfaceIndexCount ? WHITE : OVITO_CAP_LAVENDER;
            const actual = colorOf(separated.indices[offset]);
            if (expected === WHITE) {
                expect(actual).toStrictEqual(WHITE);
            } else {
                for (let channel = 0; channel < 3; channel += 1) expectApproximately(actual[channel], expected[channel]);
                expect(actual[3]).toBe(1);
            }
        }
    });

    it('separating the caps preserves the volume', () => {
        const { separated } = separateClippedBox();

        expectBoxVolume(separated.positions, separated.indices);
    });
});
