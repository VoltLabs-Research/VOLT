import { describe, expect, it } from 'vitest';
import { resolveCategoryColors } from '@modules/plugin/services/exports/category-colors';

type Rgba = [number, number, number, number];

describe('resolveCategoryColors', () => {
    it('uses a color the plugin declares as is', () => {
        const declared: Rgba = [0.4, 1, 0.4, 1];
        const resolved = resolveCategoryColors(['FCC', 'HCP'], { FCC: declared });

        expect(resolved.get('FCC')).toStrictEqual(declared);
    });

    it('does not read meaning into a name: an undeclared "FCC" is not OVITO green', () => {
        const green: Rgba = [0.4, 1, 0.4, 1];
        const resolved = resolveCategoryColors(['FCC'], undefined);

        expect(resolved.get('FCC')).toBeDefined();
        expect(resolved.get('FCC')).not.toStrictEqual(green);
    });

    it('resolves a category VOLT has never heard of to an opaque, finite color', () => {
        const color = resolveCategoryColors(['QUASICRYSTAL_APPROXIMANT'], undefined).get('QUASICRYSTAL_APPROXIMANT');

        expect(color).toBeDefined();
        expect(color!.every((channel) => Number.isFinite(channel))).toBe(true);
        expect(color![3]).toBe(1);
    });

    it('matches declarations regardless of case and separators', () => {
        const resolved = resolveCategoryColors(['Cubic diamond'], { CUBIC_DIAMOND: [0.1, 0.2, 0.3, 1] });

        expect(resolved.get('Cubic diamond')).toStrictEqual([0.1, 0.2, 0.3, 1]);
    });

    it('gives a generated color that does not depend on the input order', () => {
        const first = resolveCategoryColors(['A', 'B', 'C'], undefined);
        const again = resolveCategoryColors(['C', 'B', 'A'], undefined);

        for (const name of ['A', 'B', 'C']) {
            expect(again.get(name), name).toStrictEqual(first.get(name));
        }
    });

    it('gives distinct categories distinct colors', () => {
        const resolved = resolveCategoryColors(['A', 'B', 'C'], undefined);
        const distinct = new Set(['A', 'B', 'C'].map((name) => JSON.stringify(resolved.get(name))));

        expect(distinct.size).toBe(3);
    });

    it('keeps a cluster color stable when another cluster disappears', () => {
        const dense = resolveCategoryColors(['Cluster 1', 'Cluster 2', 'Cluster 3'], undefined);
        const sparse = resolveCategoryColors(['Cluster 1', 'Cluster 3'], undefined);

        expect(sparse.get('Cluster 3')).toStrictEqual(dense.get('Cluster 3'));
    });

    it('lets an explicit declaration win over the cluster-index rule', () => {
        const resolved = resolveCategoryColors(['Cluster 3'], { 'Cluster 3': [1, 0, 0, 1] });

        expect(resolved.get('Cluster 3')).toStrictEqual([1, 0, 0, 1]);
    });
});
