import BaseController, { Route } from '@pollium/readable/http/Controller';
import { Middleware } from '@pollium/readable/http/middleware';
import { AuthenticatedRoute } from '@pollium/readable/auth/guards';
import systemService from '@modules/system/services/SystemService';
import { systemRoutes } from '@volt/contracts/modules/system/routes';

export default class SystemController extends BaseController {
    @Route(systemRoutes.config)
    getConfig() {
        return systemService.getConfig();
    }

    @Route(systemRoutes.rbac)
    @Middleware(AuthenticatedRoute)
    getRbac() {
        return systemService.getRbac();
    }
}
