import { describe, expect, it } from 'vitest';
import { DuckDBConnection } from '@duckdb/node-api';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
    isPayloadTooLargeForJs,
    measurePayloadBytes,
    readLargePayloadDocument
} from '@modules/analysis/services/workflow/payload-document-reader';
import { readWorkflowExposurePayload } from '@modules/analysis/services/workflow/exposure-payload-reader';
import { exportMeshArtifact } from '@modules/plugin/services/exports/mesh-exporter';
import { exportAtomisticArtifact } from '@modules/plugin/services/exports/atomistic-exporter';
import type { ArtifactUploadBatch } from '@shared/contracts/types/artifact-upload';
import type { ExportExecutionInput } from '@modules/plugin/services/exports/export-node-processor-types';
import type { JsonObject } from '@shared/contracts/types/json';
import type { SubListingBatchSource } from '@shared/contracts/types/workflow-exposure';
import { Exporter, WorkflowExportType } from '@volt/contracts/modules/plugin/enums';

type GlbExporter = Exporter.MESH | Exporter.ATOMISTIC;

const REGIONS = [
    {
        region_id: 0,
        size: 2
    },
    {
        region_id: 1,
        size: 1
    }
];

const MESH_POINTS = [
    {
        index: 7,
        position: [0, 0, 0]
    },
    {
        index: 3,
        position: [1, 0, 0]
    }
];

const PER_ATOM_ROWS = [
    {
        id: 10,
        region: 0,
        rmsd: 0.11
    },
    {
        id: 11,
        region: 0,
        rmsd: 0.12
    },
    {
        id: 12,
        region: 1,
        rmsd: 0.13
    }
];

const PER_ATOM_COLUMNS = {
    id: [10, 11, 12],
    region: [0, 0, 1],
    rmsd: [0.11, 0.12, 0.13]
};

const buildPerAtomDocument = (perAtom: JsonObject | JsonObject[]): JsonObject => ({
    main_listing: {
        total_atoms: 3,
        coherent_region_count: 2
    },
    sub_listings: { regions: REGIONS },
    'export': { MeshExporter: { vertices: [] } },
    'per-atom-properties': perAtom
});

// The facets reference a missing vertex (99) and a duplicated index (7) on purpose.
const buildMeshDocument = (): JsonObject => ({
    main_listing: {
        total_nodes: 5,
        total_facets: 4
    },
    sub_listings: { points: MESH_POINTS },
    'export': {
        MeshExporter: {
            vertices: [
                ...MESH_POINTS,
                {
                    index: 11,
                    position: [0, 1, 0]
                },
                {
                    index: 4,
                    position: [0, 0, 1]
                },
                {
                    index: 7,
                    position: [2, 2, 2]
                }
            ],
            facets: [
                { vertices: [7, 3, 11] },
                { vertices: [3, 11, 4] },
                { vertices: [7, 99, 4] },
                { vertices: [4, 7, 3] }
            ]
        }
    }
});

// Mixes every color key the atomistic exporter accepts, and lists clusters out of order.
const buildAtomisticDocument = (): JsonObject => ({
    main_listing: { total_atoms: 5 },
    'export': {
        AtomisticExporter: {
            'Cluster 2': [
                {
                    id: 1,
                    pos: [0, 0, 0],
                    color: [1, 0, 0]
                },
                {
                    id: 2,
                    pos: [1, 1, 1],
                    structure_color: [0, 1, 0]
                }
            ],
            'Cluster 1': [
                {
                    id: 3,
                    pos: [2, 0, 0]
                },
                {
                    id: 4,
                    pos: [0, 2, 0],
                    rgb: [255, 128, 0]
                },
                {
                    id: 5,
                    pos: [0, 0, 2],
                    base_color: [0, 0, 1, 1]
                }
            ]
        }
    }
});

const withTempDir = async <T>(run: (dir: string) => Promise<T>): Promise<T> => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'payload-reader-test-'));
    try {
        return await run(dir);
    } finally {
        await fs.rm(dir, {
            recursive: true,
            force: true
        });
    }
};

const withConnection = async <T>(run: (connection: DuckDBConnection) => Promise<T>): Promise<T> => {
    const connection = await DuckDBConnection.create();
    try {
        return await run(connection);
    } finally {
        connection.closeSync();
    }
};

// Plugins write the whole exposure document as one JSON string in a single-row parquet.
const writePayloadParquet = async (connection: DuckDBConnection, document: JsonObject, target: string): Promise<void> => {
    const escaped = JSON.stringify(document).replace(/'/g, "''");
    await connection.run(`COPY (SELECT '${escaped}' AS payload) TO '${target}' (FORMAT PARQUET)`);
};

const collectSubListingRows = async (sources: SubListingBatchSource[]): Promise<Record<string, JsonObject[]>> => {
    const collected: Record<string, JsonObject[]> = {};
    for (const source of sources) {
        const rows: JsonObject[] = [];
        for await (const batch of source.readBatches()) {
            rows.push(...batch);
        }
        // A source that announces one count and yields another would desync paged listings.
        expect(rows, `sub-listing ${source.name}`).toHaveLength(source.rowCount);
        collected[source.name] = rows;
    }
    return collected;
};

// Runs an exporter with an upload batch that keeps the GLB in memory instead of uploading it.
const runExporter = async (exporter: GlbExporter, exportData: JsonObject, outputDirectory: string): Promise<Buffer> => {
    const staged: Buffer[] = [];
    const artifactUploadBatch: ArtifactUploadBatch = {
        stageBufferUpload: (stageInput) => {
            staged.push(stageInput.buffer);
            return Promise.resolve();
        },
        enqueue: () => Promise.resolve({ queuedUploads: staged.length }),
        cleanup: () => Promise.resolve()
    };
    const input: ExportExecutionInput = {
        executionData: {
            analysisId: 'analysis-test',
            trajectoryId: 'trajectory-test',
            pluginId: 'plugin-test',
            storageClusterId: 'cluster-1'
        },
        exposure: {
            nodeId: 'exposure-test',
            name: 'Test',
            results: 'test.parquet',
            'export': {
                exporter,
                type: WorkflowExportType.GLB
            }
        },
        decodedPayload: {},
        outputFilePath: outputDirectory,
        timestep: 0,
        storageClusterId: 'cluster-1',
        artifactUploadBatch
    };

    if (exporter === Exporter.MESH) {
        await exportMeshArtifact(input, exportData as never, 'mesh.glb', 'cluster-1', {});
    } else {
        await exportAtomisticArtifact(input, exportData as never, 'atoms.glb', 'cluster-1');
    }
    expect(staged).toHaveLength(1);
    return staged[0];
};

const expectPerAtomDocumentReads = (perAtom: JsonObject | JsonObject[]): Promise<void> => withTempDir(async (dir) => {
    const parquet = path.join(dir, 'exposure.parquet');
    await withConnection(async (connection) => {
        await writePayloadParquet(connection, buildPerAtomDocument(perAtom), parquet);

        // A tiny document must stay on the in-memory path.
        expect(isPayloadTooLargeForJs(await measurePayloadBytes(connection, parquet))).toBe(false);

        const document = await readLargePayloadDocument(connection, parquet, dir);
        expect(document.listing).toStrictEqual({
            main_listing: {
                total_atoms: 3,
                coherent_region_count: 2
            }
        });
        expect(await collectSubListingRows(document.subListingSources)).toStrictEqual({ regions: REGIONS });

        expect(document.perAtomSource).not.toBeNull();
        expect(document.perAtomSource!.rowCount).toBe(3);
        const reader = await connection.runAndReadAll(
            `SELECT * FROM read_parquet('${document.perAtomSource!.filePath}') ORDER BY atom_index`
        );
        const rows = reader.getRowObjectsJS();
        expect(rows).toHaveLength(3);
        expect(Number(rows[0].id)).toBe(10);
        expect(Number(rows[2].region)).toBe(1);
    });
});

// The columnar path must hand the exporter the same geometry the inline JSON path does.
const expectColumnarMatchesInline = (exporter: GlbExporter, document: JsonObject): Promise<void> => withTempDir(async (dir) => {
    const parquet = path.join(dir, 'exposure.parquet');
    const columnar = await withConnection(async (connection) => {
        await writePayloadParquet(connection, document, parquet);
        return readLargePayloadDocument(connection, parquet, dir);
    });

    expect(columnar.exportData).not.toBeNull();
    const columnarSection = (columnar.exportData!.export as JsonObject)[exporter] as JsonObject;
    expect(columnarSection).toHaveProperty('__parquet_source__');

    const inlineSection = (document.export as JsonObject)[exporter] as JsonObject;
    const inlineGlb = await runExporter(exporter, inlineSection, path.join(dir, 'inline'));
    const columnarGlb = await runExporter(exporter, columnarSection, path.join(dir, 'columnar'));

    expect(inlineGlb.byteLength).toBeGreaterThan(0);
    expect(columnarGlb.equals(inlineGlb)).toBe(true);
    expect(await collectSubListingRows(columnar.subListingSources)).toStrictEqual(document.sub_listings ?? {});
});

describe('workflow exposure payload reading', () => {
    it('splits a document whose per-atom properties are an array of objects', async () => {
        await expectPerAtomDocumentReads(PER_ATOM_ROWS);
    });

    it('splits a document whose per-atom properties are an object of arrays', async () => {
        await expectPerAtomDocumentReads(PER_ATOM_COLUMNS);
    });

    it('gives the same mesh GLB and sub-listings through the columnar path as inline', async () => {
        await expectColumnarMatchesInline(Exporter.MESH, buildMeshDocument());
    });

    it('gives the same atomistic GLB and sub-listings through the columnar path as inline', async () => {
        await expectColumnarMatchesInline(Exporter.ATOMISTIC, buildAtomisticDocument());
    });

    it('reads a small document end to end through readWorkflowExposurePayload', async () => {
        await withTempDir(async (dir) => {
            const parquet = path.join(dir, 'defect_mesh.parquet');
            await withConnection((connection) => writePayloadParquet(connection, buildMeshDocument(), parquet));

            const result = await readWorkflowExposurePayload(parquet);

            expect(result.subListingNames).toStrictEqual(['points']);
            expect(await collectSubListingRows(result.subListings)).toStrictEqual({ points: MESH_POINTS });
            expect(result.exportData).toBeTruthy();
        });
    });
});
