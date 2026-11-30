import { describe, test } from 'vitest';
import assert from 'node:assert/strict';
import { encodeAtomsBinary } from '@modules/trajectory/services/trajectory/atoms-binary-format';
import { toAtomsColumnarOutput } from '@modules/trajectory/services/trajectory/atoms-columnar';
import type {
    NativeAtomColumn,
    NativeAtomRow,
    NativeAtomsPage,
    NativeColumnarAtomsPage
} from '@volt/contracts/modules/trajectory/daemon';

interface FrameFixture {
    ids: Uint32Array;
    types: Uint16Array;
    positions: Float32Array;
    properties: Record<string, Int32Array | Float32Array>;
    analysisPropertyNames?: string[];
    analysisAtoms?: Record<string, unknown>[];
    totalAtoms: number;
}

const toBytes = (values: Uint32Array | Uint16Array | Int32Array | Float32Array): Uint8Array => (
    new Uint8Array(values.buffer, values.byteOffset, values.byteLength)
);

// Bytes as a socket can hand them over: inside a larger buffer, at an offset no typed view accepts.
const misaligned = (bytes: Uint8Array): Buffer => {
    const backing = Buffer.alloc(bytes.byteLength + 1);
    backing.set(bytes, 1);
    return backing.subarray(1);
};

const toRowsPage = (frame: FrameFixture): NativeAtomsPage => {
    const atoms: NativeAtomRow[] = [];
    for (let index = 0; index < frame.ids.length; index += 1) {
        const atom: NativeAtomRow = {
            id: frame.ids[index],
            type: frame.types[index],
            x: frame.positions[index * 3],
            y: frame.positions[index * 3 + 1],
            z: frame.positions[index * 3 + 2]
        };
        for (const [name, values] of Object.entries(frame.properties)) {
            atom[name] = values[index];
        }
        atoms.push(atom);
    }
    return {
        atoms,
        totalAtoms: frame.totalAtoms,
        nativeProperties: Object.keys(frame.properties),
        analysisPropertyNames: frame.analysisPropertyNames,
        analysisAtoms: frame.analysisAtoms
    };
};

const toColumnarPage = (frame: FrameFixture, wrap: (bytes: Uint8Array) => Uint8Array): NativeColumnarAtomsPage => {
    const count = frame.ids.length;
    const axis = (component: number) => Float32Array.from({ length: count }, (_, index) => frame.positions[index * 3 + component]);
    const columns: NativeAtomColumn[] = [
        {
 name: 'id', dtype: 'u32', bytes: wrap(toBytes(frame.ids)) 
},
        {
 name: 'type', dtype: 'u16', bytes: wrap(toBytes(frame.types)) 
},
        {
 name: 'x', dtype: 'f32', bytes: wrap(toBytes(axis(0))) 
},
        {
 name: 'y', dtype: 'f32', bytes: wrap(toBytes(axis(1))) 
},
        {
 name: 'z', dtype: 'f32', bytes: wrap(toBytes(axis(2))) 
},
        ...Object.entries(frame.properties).map(([name, values]): NativeAtomColumn => ({
            name,
            dtype: values instanceof Int32Array ? 'i32' : 'f32',
            bytes: wrap(toBytes(values))
        }))
    ];
    return {
        layout: 'columnar',
        atomCount: count,
        totalAtoms: frame.totalAtoms,
        nativeProperties: Object.keys(frame.properties),
        columns,
        analysisPropertyNames: frame.analysisPropertyNames,
        analysisAtoms: frame.analysisAtoms
    };
};

const createFrame = (count: number): FrameFixture => ({
    ids: Uint32Array.from({ length: count }, (_, index) => 1000 + index * 3),
    types: Uint16Array.from({ length: count }, (_, index) => 1 + (index % 4)),
    positions: Float32Array.from({ length: count * 3 }, (_, index) => Math.sin(index) * 50),
    properties: {
        c_cna: Int32Array.from({ length: count }, (_, index) => index % 5),
        v_energy: Float32Array.from({ length: count }, (_, index) => -3.5 + index * 0.01)
    },
    totalAtoms: count * 4
});

const assertSameClientBytes = (frame: FrameFixture, page: number, limit: number): void => {
    const fromRows = encodeAtomsBinary(toAtomsColumnarOutput(toRowsPage(frame), page, limit));
    for (const wrap of [(bytes: Uint8Array) => bytes, misaligned]) {
        const fromColumns = encodeAtomsBinary(toAtomsColumnarOutput(toColumnarPage(frame, wrap), page, limit));
        assert.ok(fromColumns.equals(fromRows), 'columnar and row pages encode differently');
    }
};

describe('toAtomsColumnarOutput', () => {
    test('a columnar daemon page encodes to the same bytes as the row page', () => {
        assertSameClientBytes(createFrame(1537), 2, 1537);
    });

    test('analysis values are matched by atom id, numeric and string alike, and native names win', () => {
        const frame = createFrame(64);
        frame.analysisPropertyNames = ['StructureType', 'Phase', 'c_cna'];
        // Out of order and with gaps, as the analysis store returns them.
        frame.analysisAtoms = [...frame.ids]
            .filter((_, index) => index % 3 !== 0)
            .reverse()
            .map((id, index) => ({
                id,
                StructureType: index % 4,
                Phase: index % 2 === 0 ? 'bcc' : 'fcc',
                c_cna: 99
            }));
        assertSameClientBytes(frame, 1, 64);
    });

    test('an empty page encodes like the row page', () => {
        assertSameClientBytes(createFrame(0), 9, 100);
    });

    test('a column whose size disagrees with the atom count is rejected', () => {
        const page = toColumnarPage(createFrame(8), (bytes) => bytes);
        page.columns[2] = {
 ...page.columns[2], bytes: page.columns[2].bytes.subarray(4) 
};
        assert.throws(() => toAtomsColumnarOutput(page, 1, 8), /column x has 28 bytes, expected 32/);
    });
});
