import { ObjectGatewayErrors } from '@volt/contracts/modules/cluster/daemon-errors';

export interface ObjectByteRange {
    start: number;
    end: number;
    length: number;
}

export const parseRangeHeader = (value: string | undefined, objectSize: number): ObjectByteRange | null => {
    if (!value) {
        return null;
    }

    const match = value.match(/^bytes=(\d*)-(\d*)$/i);
    if (!match) {
        throw ObjectGatewayErrors.InvalidRange();
    }

    const [, rawStart, rawEnd] = match;

    if (!rawStart && !rawEnd) {
        throw ObjectGatewayErrors.InvalidRange();
    }

    if (!rawStart) {
        const suffixLength = Number(rawEnd);
        if (!Number.isInteger(suffixLength) || suffixLength <= 0) {
            throw ObjectGatewayErrors.InvalidRange();
        }

        const boundedLength = Math.min(suffixLength, objectSize);
        return {
            start: Math.max(0, objectSize - boundedLength),
            end: objectSize - 1,
            length: boundedLength
        };
    }

    const start = Number(rawStart);
    const requestedEnd = rawEnd ? Number(rawEnd) : objectSize - 1;

    if (!Number.isInteger(start) || start < 0 || !Number.isInteger(requestedEnd) || requestedEnd < start) {
        throw ObjectGatewayErrors.InvalidRange();
    }

    if (start >= objectSize) {
        throw ObjectGatewayErrors.RangeNotSatisfiable();
    }

    const end = Math.min(requestedEnd, objectSize - 1);

    return {
        start,
        end,
        length: end - start + 1
    };
};
