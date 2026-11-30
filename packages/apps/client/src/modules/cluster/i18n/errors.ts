import { copyFor } from '@pollium/readable-react/errors/copy';
import { ClusterTransferErrors, StoragePlacementErrors, TeamClusterErrors } from '@volt/contracts/modules/cluster/errors';

const teamClusterCopy = copyFor(TeamClusterErrors, {
    AlreadyExists: 'A cluster with that name already exists in this team',
    ComputeCapabilityRequired: 'That cluster cannot run jobs in its current role',
    ComputeClusterRequired: 'Connect a cluster that can run jobs first',
    ConnectedClusterRequired: 'Connect a cluster first',
    CredentialsUnreadable: 'The cluster credentials could not be read',
    DaemonRequestFailed: 'The cluster did not answer the request',
    DaemonStreamRequestFailed: 'The cluster stopped answering partway through',
    DaemonUnavailable: 'The cluster is offline',
    DeletionAlreadyInProgress: 'This cluster is already being deleted',
    InvalidInstallRoot: 'That install folder cannot be used',
    InvalidStatusForTokenRegeneration: 'Only a cluster that is waiting to connect gets a new install command',
    NotFound: 'That cluster no longer exists',
    PasswordConfirmationUnavailable: 'Accounts without a password cannot confirm this here',
    RemoteAccessSessionClusterMismatch: 'That remote session belongs to another cluster',
    RemoteAccessSessionExpired: 'The remote session expired; open it again',
    RemoteAccessSessionForbidden: 'That remote session belongs to someone else',
    RemoteAccessSessionNotFound: 'The remote session has ended; open it again',
    RemoteAccessSessionTargetMismatch: 'That remote session was opened for another target',
    RemoteAccessSessionTeamMismatch: 'That remote session belongs to another team',
    RemoteExplorerDownloadFailed: 'The cluster could not send that file',
    RemoteExplorerListFailed: 'The cluster could not list that folder',
    RemoteExplorerNodeFailed: 'The cluster could not read that entry',
    RemoteExplorerObjectNotFound: 'That file is no longer on the cluster',
    RemoteUninstallRejected: 'The cluster refused to uninstall',
    RemoteUninstallRequestFailed: 'The uninstall request did not reach the cluster',
    StorageCapabilityRequired: 'That cluster cannot store data in its current role',
    StorageClusterRequired: 'Connect a cluster that can store data first'
});

const clusterTransferCopy = copyFor(ClusterTransferErrors, {
    DestinationClusterHardLimitReached: 'The destination cluster is full',
    DestinationClusterUnavailable: 'The destination cluster is offline',
    DestinationClusterWriteCapabilityRequired: 'The destination cluster cannot store data in its current role',
    DestinationMustDiffer: 'Pick a destination other than the source',
    Failed: 'The transfer failed',
    JobNotFound: 'That transfer job no longer exists',
    NoPlacements: 'This cluster holds nothing to transfer',
    SourceClusterReadCapabilityRequired: 'The source cluster cannot serve its data in its current role',
    SourceClusterUnavailable: 'The source cluster is offline',
    VerificationHashMismatch: 'A copied file did not match its original',
    VerificationMismatch: 'The copy did not match its original',
    VerificationMissingDestinationObject: 'A copied file is missing on the destination',
    VerificationSizeMismatch: 'A copied file has the wrong size'
});

const storagePlacementCopy = copyFor(StoragePlacementErrors, {
    AnalysisStorageClusterRequired: 'This analysis has no cluster storing it',
    NotFound: 'That data is not stored on any cluster',
    TrajectoryStorageClusterRequired: 'This trajectory has no cluster storing it'
});

/** What the cluster endpoints' own refusals say. */
export const clusterCopy = teamClusterCopy.with(clusterTransferCopy, storagePlacementCopy);
