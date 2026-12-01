import { defineErrors } from '@pollium/readable-contracts/errors';

export const AnalysisErrors = defineErrors({
    domain: 'Analysis',
    causes: {
        NotFound: 404
    }
});

export const AnalysisProvenanceErrors = defineErrors({
    domain: 'AnalysisProvenance',
    causes: {
        NotFound: 404
    }
});
