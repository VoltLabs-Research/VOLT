import BaseController, { Route } from '@pollium/readable/http/Controller';
import { Middleware } from '@pollium/readable/http/middleware';
import { AuthenticatedRoute } from '@pollium/readable/auth/guards';
import { CurrentUser } from '@pollium/readable/auth/params';
import systemService from '@modules/system/services/SystemService';
import systemUpdateService from '@modules/system/services/SystemUpdateService';
import { systemRoutes } from '@volt/contracts/modules/system/routes';

export default class SystemController extends BaseController {
    @Route(systemRoutes.config)
    getConfig() {
        return systemService.getConfig();
    }

    @Route(systemRoutes.update)
    @Middleware(AuthenticatedRoute)
    getUpdate(@CurrentUser() userId: string) {
        return systemUpdateService.status(userId);
    }

    @Route(systemRoutes.applyUpdate)
    @Middleware(AuthenticatedRoute)
    applyUpdate(@CurrentUser() userId: string) {
        return systemUpdateService.apply(userId);
    }
}
