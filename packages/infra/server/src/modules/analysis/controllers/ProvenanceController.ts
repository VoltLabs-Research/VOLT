import { Route } from '@pollium/readable/http/Controller';
import { IdParam, Query } from '@pollium/readable/http/params';
import { Middleware } from '@pollium/readable/http/middleware';
import { AuthenticatedController } from '@pollium/readable/auth/guards';
import { teamScoped } from '@modules/team/guards/team-scoped';
import { TeamArea } from '@volt/contracts/modules/team/access';
import { ProvenanceService } from '@modules/analysis/services/ProvenanceService';
import { provenanceRoutes } from '@volt/contracts/modules/analysis/routes';

interface ProvenanceQuery {
    pluginName?: string;
    pluginVersion?: string;
    trajectoryId?: string;
    executedBy?: string;
    from?: string;
    to?: string;
    limit?: string;
    skip?: string;
}

@Middleware(teamScoped(TeamArea.Analysis))
export default class ProvenanceController extends AuthenticatedController {
    #service = new ProvenanceService();

    @Route(provenanceRoutes.query)
    async query(
        @IdParam('teamId') teamId: string,
        @Query() query: ProvenanceQuery
    ){
        const { pluginName, pluginVersion, trajectoryId, executedBy, from, to, limit, skip } = query;
        const records = await this.#service.queryProvenance({
            teamId,
            pluginName,
            pluginVersion,
            trajectoryId,
            executedBy,
            fromDate: from ? new Date(from) : undefined,
            toDate: to ? new Date(to) : undefined,
            limit: limit ? Number(limit) : undefined,
            skip: skip ? Number(skip) : undefined
        });
        return { records };
    }

    @Route(provenanceRoutes.get)
    get(
        @IdParam('teamId') teamId: string,
        @IdParam('provenanceId') provenanceId: string
    ){
        return this.#service.getRequired(teamId, provenanceId);
    }

    @Route(provenanceRoutes.reproduce)
    reproduce(
        @IdParam('teamId') teamId: string,
        @IdParam('provenanceId') provenanceId: string
    ){
        return this.#service.getReproduction(teamId, provenanceId);
    }
}
