import type { ClientToolHandler, ClientToolResult } from '@/modules/ai/contracts/tools';
import { buildCanvasPath } from '@/modules/canvas/utils/canvas-path';
import type { OpenInViewerInput } from '@volt/contracts/modules/ai/ai-tools';

const openInViewer: ClientToolHandler<OpenInViewerInput> = {
    name: 'open_in_viewer',

    run(input, ctx): ClientToolResult {
        const trajectoryId = input.trajectoryId.trim();

        if (!trajectoryId) {
            return {
                ok: false,
                summary: 'Could not open the viewer.',
                reason: 'missing_trajectory_id',
                hint: 'A trajectoryId is required. Resolve one with global_search / list_* first.'
            };
        }

        const ownerId = input.ownerId?.trim();
        const analysisId = input.analysisId?.trim();

        const path = buildCanvasPath(trajectoryId, {
            ownerId: ownerId || undefined,
            analysisId: analysisId || undefined
        });

        ctx.navigate(path);

        return {
            ok: true,
            summary: 'Opened the trajectory in the 3D viewer.',
            data: {
                path,
                trajectoryId,
                ownerId: ownerId || undefined,
                analysisId: analysisId || undefined
            }
        };
    }
};

export default openInViewer;
