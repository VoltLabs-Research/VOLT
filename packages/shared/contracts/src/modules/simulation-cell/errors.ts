import { defineErrors } from '@pollium/readable-contracts/errors';

export const SimulationCellErrors = defineErrors({
    domain: 'SimulationCell',
    causes: {
        NotFound: 404
    }
});
