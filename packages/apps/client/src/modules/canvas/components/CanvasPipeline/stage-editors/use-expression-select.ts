import { ExpressionError } from '@voltstack/expressions';
import { useMemo } from 'react';
import { compileExpression } from '@/modules/canvas/utils/compile-expression';
import { createExpressionAtomContext } from '@/modules/canvas/utils/expression-atom-context';
import type { GetAtomsResponse } from '@/modules/trajectory/api/services/trajectory-service';

interface UseExpressionSelectResult {
    matchCount: number | null;
    isValid: boolean;
    error?: string;
}

const useExpressionSelect = (
    expression: string,
    atomBuffer: GetAtomsResponse | null | undefined,
    frameIndex = 0,
    cellVolume = 0
): UseExpressionSelectResult => useMemo(() => {
    if (!expression.trim() || !atomBuffer) {
        return {
            matchCount: null,
            isValid: false
        };
    }

    try {
        const context = createExpressionAtomContext(atomBuffer, frameIndex, cellVolume);
        return {
            matchCount: compileExpression(expression, context).select().count,
            isValid: true
        };
    } catch (error) {
        return {
            matchCount: null,
            isValid: false,
            error: error instanceof ExpressionError ? error.message : String(error)
        };
    }
}, [expression, atomBuffer, frameIndex, cellVolume]);

export default useExpressionSelect;
