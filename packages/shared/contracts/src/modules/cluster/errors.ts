import { defineErrors } from '@pollium/readable-contracts/errors';

export const TeamClusterErrors = defineErrors({
    domain: 'TeamCluster',
    causes: {
        AlreadyExists: 409,
        ComputeCapabilityRequired: 409,
        ComputeClusterRequired: 409,
        ConnectedClusterRequired: 409,
        CredentialsUnreadable: 409,
        DaemonRequestFailed: 502,
        DaemonStreamRequestFailed: 502,
        DaemonUnavailable: 409,
        DeletionAlreadyInProgress: 409,
        InvalidInstallRoot: 400,
        InvalidStatusForTokenRegeneration: 409,
        NotFound: 404,
        PasswordConfirmationUnavailable: 400,
        RemoteAccessSessionClusterMismatch: 403,
        RemoteAccessSessionExpired: 404,
        RemoteAccessSessionForbidden: 403,
        RemoteAccessSessionNotFound: 404,
        RemoteAccessSessionTargetMismatch: 403,
        RemoteAccessSessionTeamMismatch: 403,
        RemoteExplorerDownloadFailed: 502,
        RemoteExplorerListFailed: 502,
        RemoteExplorerNodeFailed: 502,
        RemoteExplorerObjectNotFound: 404,
        RemoteUninstallRejected: 409,
        RemoteUninstallRequestFailed: 409,
        StorageCapabilityRequired: 409,
        StorageClusterRequired: 409
    }
});

// What the server answers a cluster daemon (enrolment, lifecycle, job ownership, object store); the web app never sees these.
export const ClusterDaemonErrors = defineErrors({
    domain: 'ClusterDaemon',
    causes: {
        AnalysisClusterMismatch: 403,
        AnalysisNotFound: 404,
        AnalysisPluginMismatch: 400,
        AnalysisStorageClusterRequired: 409,
        AnalysisTeamMismatch: 403,
        AnalysisTrajectoryMismatch: 400,
        AnalysisTrajectoryTeamMismatch: 409,
        EnrollmentAlreadyCompleted: 409,
        EnrollmentInvalid: 401,
        LifecycleStatusInvalid: 400,
        ObjectStoreContentLengthRequired: 400,
        ObjectStoreForbidden: 403,
        ObjectStoreInvalidContentLength: 400,
        ObjectStoreInvalidPath: 400,
        ObjectStoreMethodNotAllowed: 405,
        ObjectStoreObjectKeyRequired: 400,
        ObjectStoreOwnerNotFound: 404,
        ObjectStoreRouteNotFound: 404,
        ObjectStoreUnauthorized: 401,
        SceneArtifactBatchAuthMismatch: 400,
        SocketLifecycleOnly: 400,
        TrajectoryClusterMismatch: 403,
        TrajectoryNotFound: 404,
        TrajectoryStorageClusterRequired: 409,
        TrajectoryTeamMismatch: 403,
        Unauthorized: 401
    }
});

export const ClusterTransferErrors = defineErrors({
    domain: 'ClusterTransfer',
    causes: {
        DestinationClusterHardLimitReached: 409,
        DestinationClusterUnavailable: 409,
        DestinationClusterWriteCapabilityRequired: 409,
        DestinationMustDiffer: 409,
        Failed: 500,
        JobNotFound: 404,
        NoPlacements: 409,
        SourceClusterReadCapabilityRequired: 409,
        SourceClusterUnavailable: 409,
        VerificationHashMismatch: 409,
        VerificationMismatch: 409,
        VerificationMissingDestinationObject: 409,
        VerificationSizeMismatch: 409
    }
});

export const ClusterObjectErrors = defineErrors({
    domain: 'ClusterObject',
    causes: {
        ContentLengthMismatch: 400,
        ContentLengthRequired: 400,
        GatewayFailed: 502,
        InvalidSignedUrl: 401
    }
});

export const StoragePlacementErrors = defineErrors({
    domain: 'StoragePlacement',
    causes: {
        AnalysisStorageClusterRequired: 409,
        NotFound: 404,
        TrajectoryStorageClusterRequired: 409
    }
});
