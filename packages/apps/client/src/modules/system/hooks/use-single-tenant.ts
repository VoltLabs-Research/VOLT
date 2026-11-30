import { systemRoutes } from '@volt/contracts/modules/system/routes';
import { useQuery } from '@pollium/readable-react/query/useQuery';

// A deployment's mode is fixed for the life of the server.
export const useSingleTenant = (): boolean => {
    return useQuery(systemRoutes.config, undefined, { staleMs: Infinity }).data?.mode === 'local';
};
