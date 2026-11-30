// Binary values reach the daemon as raw bytes or, after a JSON hop, as the shape Buffer#toJSON
// produces; toBytes also accepts indexed objects of bytes.
export type BinaryChunk = ArrayBuffer | ArrayBufferView | { type: 'Buffer'; data: number[] };

const readByte = (value: object, index: number): number => {
    const byte = (value as Record<string, unknown>)[String(index)];
    if (typeof byte !== 'number') {
        throw new TypeError('bytes: buffer object contains a non-number byte');
    }
    return byte;
};

export const toBytes = (value: unknown): Uint8Array => {
    if (value instanceof Uint8Array) {
        return value;
    }

    if (value instanceof ArrayBuffer) {
        return new Uint8Array(value);
    }

    if (ArrayBuffer.isView(value)) {
        return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    }

    if (Array.isArray(value)) {
        return Uint8Array.from(value);
    }

    if (value && typeof value === 'object') {
        const { data, length } = value as { data?: unknown; length?: unknown };
        if (Array.isArray(data)) {
            return Uint8Array.from(data);
        }

        const byteCount = typeof length === 'number' && Number.isInteger(length) && length >= 0
            ? length
            : Object.keys(value).filter((key) => /^(0|[1-9]\d*)$/.test(key)).length;
        if (byteCount > 0 || length === 0) {
            const bytes = new Uint8Array(byteCount);
            for (let index = 0; index < byteCount; index += 1) {
                bytes[index] = readByte(value, index);
            }
            return bytes;
        }
    }

    throw new TypeError('bytes: expected binary chunk');
};
