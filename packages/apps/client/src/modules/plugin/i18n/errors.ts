import { copyFor } from '@pollium/readable-react/errors/copy';
import { PluginErrors, RegistryErrors } from '@volt/contracts/modules/plugin/errors';

const pluginTableCopy = copyFor(PluginErrors, {
    ArchiveInvalid: 'That file is not a plugin archive',
    BinaryNotFound: 'This plugin has no binary uploaded',
    BinaryUploadMismatch: 'The uploaded binary does not match what was announced; upload it again',
    ExecutorBinaryNotAccessible: 'The cluster cannot reach the plugin binary',
    ExecutorBinaryStorageUnavailable: 'The plugin binary storage is unavailable right now',
    ExposureChartUnsupportedArtifact: 'That output cannot be drawn as a chart',
    ExposureExportEmpty: 'There is nothing to export yet',
    ExposurePanelUnsupportedVersion: 'That output was made by a version this view cannot read',
    NodeNotFound: 'That step is no longer in the workflow',
    NotFound: 'That plugin no longer exists',
    NotPublished: 'Publish the plugin first',
    NotValidCannotExecute: 'Fix the workflow before running it',
    NotValidCannotPublish: 'Fix the workflow before publishing it',
    PipelineRunNotFound: 'That run no longer exists',
    PipelineStagePluginRequired: 'Every stage needs a plugin'
});

const registryCopy = copyFor(RegistryErrors, {
    InvalidPackageName: 'That package name is not valid',
    PackageInvalid: 'That package is not a valid plugin',
    PackageNameRequired: 'Enter a package name',
    PackageNotFound: 'That package is not in the registry',
    PlatformBuildMissing: 'This plugin has no build for this cluster\'s platform',
    PlatformUnavailable: 'The cluster has not reported its platform yet. Try again once it is connected',
    Unavailable: 'The plugin registry is not answering right now'
});

/** What the plugin and registry endpoints' own refusals say. */
export const pluginCopy = pluginTableCopy.with(registryCopy);
