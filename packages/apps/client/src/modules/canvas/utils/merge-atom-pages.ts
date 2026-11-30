import type {
    AtomColumnDType,
    AtomColumnView,
    GetAtomsResponse
} from '@/modules/trajectory/api/services/trajectory-service';

type NumericValues = Exclude<AtomColumnView['values'], string[]>;
type NumericConstructor = new (length: number) => NumericValues;

const NUMERIC_CONSTRUCTORS: Record<Exclude<AtomColumnDType, 'str'>, NumericConstructor> = {
    f32: Float32Array,
    u32: Uint32Array,
    u16: Uint16Array,
    i32: Int32Array
};

// One column over every page. A page can lack a column, as an analysis may have values for some
// pages' atoms only, and can type it as text where another typed it as numbers: the merged column
// is text if any page has it as text, and a page without it reads as NaN, or 0 for integers, or ''.
const mergeColumn = (pages: GetAtomsResponse[], name: string): AtomColumnView => {
    const parts = pages.map((page) => page.getColumn(name));
    const total = pages.reduce((count, page) => count + page.count, 0);

    if (parts.some((part) => part?.dtype === 'str')) {
        const values: string[] = [];
        pages.forEach((page, index) => {
            const part = parts[index];
            for (let row = 0; row < page.count; row += 1) {
                values.push(part ? String(part.values[row]) : '');
            }
        });
        return {
            name,
            dtype: 'str',
            values
        };
    }

    const dtypes = new Set(parts.flatMap((part) => (part ? [part.dtype as Exclude<AtomColumnDType, 'str'>] : [])));
    const [onlyDtype] = dtypes;
    const dtype = dtypes.size === 1 ? onlyDtype : 'f32';
    const values = new NUMERIC_CONSTRUCTORS[dtype](total);
    let offset = 0;
    pages.forEach((page, index) => {
        const part = parts[index];
        if (part) {
            values.set(part.values as NumericValues, offset);
        } else if (dtype === 'f32') {
            values.fill(Number.NaN, offset, offset + page.count);
        }
        offset += page.count;
    });
    return {
        name,
        dtype,
        values
    };
};

// The pages of one frame, in page order, as the single page holding all of its atoms.
export const mergeAtomPages = (pages: GetAtomsResponse[]): GetAtomsResponse => {
    if (pages.length === 1) {
        return pages[0];
    }

    const names = [...new Set(pages.flatMap((page) => page.columns.map((column) => column.name)))];
    const columns = names.map((name) => mergeColumn(pages, name));
    const columnsByName = new Map(columns.map((column) => [column.name, column]));
    const count = pages.reduce((sum, page) => sum + page.count, 0);

    return {
        count,
        total: pages[0].total,
        page: 1,
        limit: count,
        totalPages: 1,
        propertyNames: [...new Set(pages.flatMap((page) => page.propertyNames))],
        columns,
        getColumn: (name: string) => columnsByName.get(name)
    };
};
