import { copyFor } from '@pollium/readable-react/errors/copy';
import {
    ColorCodingErrors,
    ParticleFilterErrors,
    SceneArtifactErrors,
    TrajectoryCloneErrors,
    TrajectoryErrors,
    TrajectoryUploadSessionErrors
} from '@volt/contracts/modules/trajectory/errors';

/** What the trajectory endpoints say when they refuse; the codes every endpoint answers are the app's. */
export const trajectoryCopy = copyFor(TrajectoryErrors, {
    AnalysesNoCompletedExports: 'This trajectory has no finished analyses to download yet',
    AnalysesNoTimestepArtifacts: 'No frame of this trajectory has analysis results to download',
    AnalysisMismatch: 'That analysis belongs to another trajectory',
    AtomsFormatUnsupported: 'The atoms of this frame cannot be read in this format',
    CreationNoValidFiles: 'None of the uploaded files is a trajectory VOLT can read',
    CreationStagedObjectUnreadable: 'An uploaded file could not be read back from storage',
    DumpNotFound: 'That frame of the trajectory no longer exists',
    FolderNotFound: 'That folder no longer exists',
    GlbNotFound: 'That frame has no 3D model yet',
    InvalidTimestep: 'That frame is not part of this trajectory',
    NoFrames: 'This trajectory has no frames',
    NotFound: 'That trajectory no longer exists',
    ParticleFilterConditionsRequired: 'Add a condition to the filter first',
    PreviewNotFound: 'This trajectory has no preview yet',
    SampleNotFound: 'That sample simulation no longer exists',
    StorageClusterRequired: 'Connect a storage cluster to the team to keep trajectories'
});

export const trajectoryUploadCopy = copyFor(TrajectoryUploadSessionErrors, {
    AlreadyCommitted: 'This upload was already received',
    Expired: 'The upload took too long and expired. Upload the files again.',
    Forbidden: 'This upload was started by another account',
    NotFound: 'This upload no longer exists. Upload the files again.',
    NotPending: 'This upload is no longer waiting for files',
    UnsupportedResource: 'This upload cannot be committed here'
});

export const trajectoryCloneCopy = copyFor(TrajectoryCloneErrors, {
    Failed: 'The trajectory could not be copied',
    JobNotFound: 'That copy is no longer running',
    StorageClusterRequired: 'Connect a storage cluster to the team to copy trajectories'
});

export const sceneArtifactCopy = copyFor(SceneArtifactErrors, {
    NotFound: 'That scene object no longer exists',
    NotGlb: 'That scene object has no 3D model'
});

export const colorCodingCopy = copyFor(ColorCodingErrors, {
    MissingParams: 'Pick a property and a range for the color coding'
});

export const particleFilterCopy = copyFor(ParticleFilterErrors, {
    PluginPropertyUnavailable: 'That property is not available for this frame'
});

// Every trajectory table, for a call that may answer from more than one.
export const trajectoryModuleCopy = trajectoryCopy.with(
    trajectoryUploadCopy,
    trajectoryCloneCopy,
    sceneArtifactCopy,
    colorCodingCopy,
    particleFilterCopy
);
