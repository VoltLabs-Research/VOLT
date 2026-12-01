// The path that opens a trajectory in the canvas, optionally in a collaborator's workspace and on
// one of its analyses. The canvas reads the analysis back from the same `analysisId` parameter
// (hooks/use-canvas-url-state.ts), so every link to it is built here.
export const buildCanvasPath = (
    trajectoryId: string,
    options?: { ownerId?: string; analysisId?: string }
): string => {
    let path = `/canvas/${encodeURIComponent(trajectoryId)}`;
    if (options?.ownerId) {
        path += `/workspace/${encodeURIComponent(options.ownerId)}`;
    }
    if (options?.analysisId) {
        path += `?${new URLSearchParams({ analysisId: options.analysisId }).toString()}`;
    }
    return path;
};
