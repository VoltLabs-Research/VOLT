import { defineErrors } from '@pollium/readable-contracts/errors';

export const TrajectoryErrors = defineErrors({
    domain: 'Trajectory',
    causes: {
        AnalysesNoCompletedExports: 409,
        AnalysesNoTimestepArtifacts: 409,
        AnalysisMismatch: 400,
        AtomsFormatUnsupported: 400,
        CreationNoValidFiles: 422,
        CreationStagedObjectUnreadable: 422,
        DumpNotFound: 404,
        FolderNotFound: 404,
        GlbNotFound: 404,
        InvalidTimestep: 400,
        NoFrames: 422,
        NotFound: 404,
        ParticleFilterConditionsRequired: 400,
        PreviewNotFound: 404,
        SampleNotFound: 404,
        StorageClusterRequired: 409
    }
});

export const TrajectoryUploadSessionErrors = defineErrors({
    domain: 'TrajectoryUploadSession',
    causes: {
        AlreadyCommitted: 409,
        Expired: 400,
        Forbidden: 403,
        NotFound: 404,
        NotPending: 409,
        UnsupportedResource: 400
    }
});

export const TrajectoryCloneErrors = defineErrors({
    domain: 'TrajectoryClone',
    causes: {
        Failed: 500,
        JobNotFound: 404,
        StorageClusterRequired: 409
    }
});

export const SceneArtifactErrors = defineErrors({
    domain: 'SceneArtifact',
    causes: {
        NotFound: 404,
        NotGlb: 400
    }
});

export const ColorCodingErrors = defineErrors({
    domain: 'ColorCoding',
    causes: {
        MissingParams: 400
    }
});

export const ParticleFilterErrors = defineErrors({
    domain: 'ParticleFilter',
    causes: {
        PluginPropertyUnavailable: 400
    }
});
