import { DefineEventGroup, Event } from '@pollium/readable/events/EventBus';
import ScriptingNotebook from '@modules/scripting/models/ScriptingNotebook';
import scriptingSessionOrchestrator from '@modules/scripting/services/DaemonScriptingSessionOrchestrator';
import notebookCredentialService from '@modules/scripting/services/NotebookCredentialService';

@DefineEventGroup('trajectory')
export default class TrajectoryEvents {
    @Event('deleted')
    async detachTrajectoryNotebooks({ trajectoryId }: EventMap['trajectory.deleted']) {
        const notebooks = await ScriptingNotebook.findBy({ trajectory: trajectoryId });
        await scriptingSessionOrchestrator.deleteSession(trajectoryId);
        for (const notebook of notebooks) {
            await notebookCredentialService.revokeSecretKey(notebook);
        }
        await ScriptingNotebook.delete({ trajectory: trajectoryId });
    }
}
