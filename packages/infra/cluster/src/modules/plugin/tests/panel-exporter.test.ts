import { describe, expect, it } from 'vitest';
import { resolvePanelBlocks } from '@modules/plugin/services/exports/panel-exporter';
import { buildObjectPath } from '@modules/plugin/services/exports/export-node-processor-shared';
import type {
    PanelBlockDeclaration,
    PanelExportOptions
} from '@modules/plugin/services/exports/export-node-processor-types';
import type { JsonObject } from '@shared/contracts/types/json';
import { Exporter, WorkflowExportType } from '@volt/contracts/modules/plugin/enums';

const options = (blocks: PanelBlockDeclaration[]): PanelExportOptions => ({ blocks });

// Shaped like what polyhedral-template-matching writes.
const ptmPayload: JsonObject = {
    structure_counts: {
        rows: [
            {
                structure_id: 0,
                structure_name: 'OTHER',
                count: 36714,
                fraction: 0.16611091253772267
            },
            {
                structure_id: 1,
                structure_name: 'SC',
                count: 184307,
                fraction: 0.8338890874622773
            }
        ]
    },
    rmsd_histogram: {
        count: Array.from({ length: 100 }, (_, index) => 100 - index),
        interval_start: 0,
        interval_end: 0.1414,
        cutoff: 0.1
    }
};

const TABLE_BLOCK: PanelBlockDeclaration = {
    kind: 'table',
    title: 'Structure analysis results',
    source: 'structure_counts.rows',
    label: 'structure_name',
    colorBy: 'structure_name',
    columns: [
        {
            column: 'count',
            label: 'Count',
            format: 'integer'
        },
        {
            column: 'fraction',
            label: 'Fraction',
            format: 'percent'
        }
    ]
};

const INTERVAL_CHART_BLOCK: PanelBlockDeclaration = {
    kind: 'chart',
    title: 'RMSD distribution',
    chartType: 'line',
    values: 'rmsd_histogram.count',
    x: {
        kind: 'interval',
        start: 0,
        end: { source: 'rmsd_histogram.interval_end' }
    },
    xAxisLabel: 'RMSD',
    markers: [{
        value: { source: 'rmsd_histogram.cutoff' },
        label: 'RMSD cutoff',
        style: 'zone'
    }]
};

const CATEGORY_CHART_BLOCK: PanelBlockDeclaration = {
    kind: 'chart',
    title: 'Chemical ordering',
    chartType: 'bar',
    values: 'ordering.counts',
    x: {
        kind: 'categories',
        source: 'ordering.names'
    }
};

const PATH_INPUT = {
    executionData: {
        trajectoryId: 'traj1',
        analysisId: 'an1'
    },
    timestep: 1275000,
    exposure: { nodeId: 'ptm-analysis-exposure' }
} as Parameters<typeof buildObjectPath>[0];

describe('resolvePanelBlocks', () => {
    it('resolves a table with the declared label and columns', () => {
        const table = resolvePanelBlocks(ptmPayload, options([TABLE_BLOCK])).find((block) => block.kind === 'table');

        expect(table?.kind).toBe('table');
        if (table?.kind !== 'table') return;
        expect(table.rows).toHaveLength(2);
        expect(table.rows[0].structure_name).toBe('OTHER');
        expect(table.rows[1].count).toBe(184307);
        expect(table.truncated).toBeUndefined();
    });

    it('resolves a binned chart: values, a dotted interval end and a dotted marker', () => {
        const chart = resolvePanelBlocks(ptmPayload, options([INTERVAL_CHART_BLOCK])).find((block) => block.kind === 'chart');

        expect(chart?.kind).toBe('chart');
        if (chart?.kind !== 'chart') return;
        expect(chart.values).toHaveLength(100);
        expect(chart.interval?.start).toBe(0);
        expect(chart.interval?.end).toBe(0.1414);
        expect(chart.categories).toBeUndefined();
        expect(chart.markers?.[0].value).toBe(0.1);
        expect(chart.markers?.[0].style).toBe('zone');
    });

    it('gives a categorical chart labels parallel to its values', () => {
        const [chart] = resolvePanelBlocks(
            {
                ordering: {
                    names: ['FCC', 'HCP', 'BCC'],
                    counts: [10, 20, 30]
                }
            },
            options([CATEGORY_CHART_BLOCK])
        );

        expect(chart?.kind).toBe('chart');
        if (chart?.kind !== 'chart') return;
        expect(chart.categories).toHaveLength(3);
        expect(chart.values).toHaveLength(3);
        expect(chart.interval).toBeUndefined();
    });

    it('produces no block at all for an absent source', () => {
        expect(resolvePanelBlocks({}, options([TABLE_BLOCK, INTERVAL_CHART_BLOCK]))).toHaveLength(0);
    });

    it('produces an omitted block with a reason for a present but wrong-shaped source', () => {
        const blocks = resolvePanelBlocks({ structure_counts: { rows: 'not-an-array' } }, options([TABLE_BLOCK]));

        expect(blocks).toHaveLength(1);
        expect(blocks[0].kind).toBe('omitted');
        if (blocks[0].kind !== 'omitted') return;
        expect(blocks[0].reason).toContain('not an array');
    });

    it('truncates an over-cap table and says so', () => {
        const rows = Array.from({ length: 600 }, (_, index) => ({
            structure_name: `S${index}`,
            count: index,
            fraction: 0
        }));
        const [table] = resolvePanelBlocks({ structure_counts: { rows } }, options([TABLE_BLOCK]));

        expect(table?.kind).toBe('table');
        if (table?.kind !== 'table') return;
        expect(table.rows).toHaveLength(512);
        expect(table.truncated?.shown).toBe(512);
        expect(table.truncated?.total).toBe(600);
    });

    it('refuses an over-cap chart rather than clipping it', () => {
        const [chart] = resolvePanelBlocks(
            {
                rmsd_histogram: {
                    count: Array.from({ length: 5000 }, () => 1),
                    interval_end: 1
                }
            },
            options([INTERVAL_CHART_BLOCK])
        );

        expect(chart?.kind).toBe('omitted');
        if (chart?.kind !== 'omitted') return;
        expect(chart.reason).toContain('5000');
    });

    it('refuses categories that do not match the values', () => {
        const [chart] = resolvePanelBlocks(
            {
                ordering: {
                    names: ['FCC', 'HCP'],
                    counts: [1, 2, 3]
                }
            },
            options([CATEGORY_CHART_BLOCK])
        );

        expect(chart?.kind).toBe('omitted');
        if (chart?.kind !== 'omitted') return;
        expect(chart.reason).toContain('different lengths');
    });

    it('resolves a stat to a scalar', () => {
        const [stat] = resolvePanelBlocks(
            { totals: { atoms: 221021 } },
            options([{
                kind: 'stat',
                title: 'Atoms',
                source: 'totals.atoms',
                format: 'integer'
            }])
        );

        expect(stat?.kind).toBe('stat');
        if (stat?.kind !== 'stat') return;
        expect(stat.value).toBe(221021);
    });

    it('omits a block kind it does not know instead of crashing, so a newer plugin still renders', () => {
        const [unknown] = resolvePanelBlocks(
            { totals: { atoms: 221021 } },
            options([{
                kind: 'histogram-3d',
                title: 'From the future'
            } as unknown as PanelBlockDeclaration])
        );

        expect(unknown?.kind).toBe('omitted');
        if (unknown?.kind !== 'omitted') return;
        expect(unknown.reason).toContain('histogram-3d');
    });

    it('keys a panel under panels/ with a .json extension', () => {
        expect(buildObjectPath(PATH_INPUT, Exporter.PANEL, WorkflowExportType.PANEL_JSON))
            .toBe('trajectory-traj1/analysis-an1/panels/1275000/ptm-analysis-exposure.json');
    });

    it('leaves the glb object path unchanged by the panel branch', () => {
        expect(buildObjectPath(PATH_INPUT, Exporter.ATOMISTIC, WorkflowExportType.GLB))
            .toBe('trajectory-traj1/analysis-an1/glb/1275000/ptm-analysis-exposure.glb');
    });
});
