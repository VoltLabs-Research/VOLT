import { defineErrors } from '@pollium/readable-contracts/errors';

// What a cluster daemon answers: its object gateway's HTTP errors and its command answers' `error`.
// The server never forwards these as they are; it answers its own 502 with the daemon's code as the
// detail (`ClusterObject::GatewayFailed:<code>`, `TeamCluster::DaemonRequestFailed:<code>`).

export const ObjectGatewayErrors = defineErrors({
    domain: 'ObjectGateway',
    causes: {
        BucketNotAllowed: 403,
        DirectAccessTokenRequired: 401,
        InvalidDirectAccessToken: 401,
        InvalidListLimit: 400,
        InvalidPathEncoding: 400,
        InvalidRange: 416,
        MethodNotAllowed: 405,
        MissingContentLength: 400,
        MissingPrefix: 400,
        ObjectNotFound: 404,
        RangeNotSatisfiable: 416,
        RouteNotFound: 404
    }
});

export const DaemonCommandErrors = defineErrors({
    domain: 'DaemonCommand',
    causes: {
        LinkLost: 503,
        StreamNotRequested: 406,
        Unknown: 404
    }
});

// A session the server asked the daemon to attach (the Jupyter websocket proxy).
export const DaemonSessionErrors = defineErrors({
    domain: 'DaemonSession',
    causes: {
        AttachFailed: 502,
        AttachInProgress: 409,
        AttachTimedOut: 504,
        KindUnsupported: 400,
        TargetUrlRequired: 400
    }
});

// A container the daemon was asked to run (a notebook's Jupyter, a team container) needs an image it
// neither holds nor could pull; the registry's reason stays in the daemon's log.
export const DaemonDockerErrors = defineErrors({
    domain: 'DaemonDocker',
    causes: {
        ImagePullFailed: 502
    }
});

// Why a queue job failed when no worker was left to say: it outlived the worker running it twice.
// It reaches the server as the `error` of the job's failure event, like a worker's own failure.
export const DaemonJobErrors = defineErrors({
    domain: 'DaemonJob',
    causes: {
        WorkerStopped: 500
    }
});

export const AnalysisStartErrors = defineErrors({
    domain: 'AnalysisStart',
    causes: {
        EmptyExecutionPlan: 422,
        InvalidEntrypoint: 400,
        MissingTimestep: 422
    }
});

export const PluginRegistryErrors = defineErrors({
    domain: 'PluginRegistry',
    causes: {
        BinaryMissing: 422,
        ChecksumMismatch: 422,
        DownloadFailed: 502,
        WorkflowMissing: 422
    }
});

export const PluginSyncErrors = defineErrors({
    domain: 'PluginSync',
    causes: {
        Unavailable: 503
    }
});

export const DaemonTrajectoryErrors = defineErrors({
    domain: 'DaemonTrajectory',
    causes: {
        CloneInvalidTimestep: 400,
        // The source has fewer frame dumps than the server listed; the detail is how many are missing.
        CloneMissingFrames: 409,
        NoValidFrames: 422,
        OwnerClusterRequired: 400,
        StagedObjectUnreadable: 422,
        UploadIncomplete: 422,
        UploadSizeMismatch: 422
    }
});

export const FilterErrors = defineErrors({
    domain: 'Filter',
    causes: {
        EmptyResult: 422,
        MaskLengthMismatch: 400,
        PropertyNotFound: 422,
        StringOperatorUnsupported: 400
    }
});

export const ModifierErrors = defineErrors({
    domain: 'Modifier',
    causes: {
        ValuesUnavailable: 422
    }
});
