import BaseController, { Route } from '@pollium/readable/http/Controller';
import { Body, IdParam } from '@pollium/readable/http/params';
import clusterDaemonLifecycleService from '@modules/cluster/services/daemon/ClusterDaemonLifecycleService';
import { clusterLifecycleRoutes } from '@volt/contracts/modules/cluster/routes';
import type {
    GenerateTeamClusterInstallManifestInput,
    ProcessTeamClusterHealthcheckInput
} from '@volt/contracts/modules/cluster/http';

// A daemon calls these before it has a session: the enrollment token or its own password is the
// credential, checked by the service.
export default class ClusterLifecycleController extends BaseController {
    @Route(clusterLifecycleRoutes.processHealthcheck)
    processHealthcheck(
        @IdParam('teamClusterId') teamClusterId: string,
        @Body() input: ProcessTeamClusterHealthcheckInput
    ){
        return clusterDaemonLifecycleService.processHealthcheck({
            teamClusterId,
            enrollmentToken: input.enrollmentToken,
            installedVersion: input.installedVersion
        });
    }

    @Route(clusterLifecycleRoutes.generateInstallManifest)
    generateInstallManifest(
        @IdParam('teamClusterId') teamClusterId: string,
        @Body() input: GenerateTeamClusterInstallManifestInput
    ){
        return clusterDaemonLifecycleService.generateInstallManifest({
            teamClusterId,
            daemonPassword: input.daemonPassword,
            installRoot: input.installRoot,
            ports: input.ports
        });
    }
}
