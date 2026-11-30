import { copyFor } from '@pollium/readable-react/errors/copy';
import { AnalysisErrors, AnalysisProvenanceErrors } from '@volt/contracts/modules/analysis/errors';

/** What the analysis endpoints say when they refuse; the codes every endpoint answers are the app's. */
export const analysisCopy = copyFor(AnalysisErrors, {
    NotFound: 'That analysis no longer exists'
}).with(copyFor(AnalysisProvenanceErrors, {
    NotFound: 'That analysis record no longer exists'
}));
