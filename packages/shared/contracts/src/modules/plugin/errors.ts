import { defineErrors } from '@pollium/readable-contracts/errors';

export const PluginErrors = defineErrors({
    domain: 'Plugin',
    causes: {
        ArchiveInvalid: 400,
        BinaryNotFound: 404,
        BinaryUploadMismatch: 400,
        ExecutorBinaryNotAccessible: 409,
        ExecutorBinaryStorageUnavailable: 503,
        ExposureChartUnsupportedArtifact: 400,
        ExposureExportEmpty: 404,
        ExposurePanelUnsupportedVersion: 400,
        NodeNotFound: 404,
        NotFound: 404,
        NotPublished: 400,
        NotValidCannotExecute: 400,
        NotValidCannotPublish: 400,
        PipelineRunNotFound: 404,
        PipelineStagePluginRequired: 400
    }
});

export const RegistryErrors = defineErrors({
    domain: 'Registry',
    causes: {
        InvalidPackageName: 400,
        PackageInvalid: 422,
        PackageNameRequired: 400,
        PackageNotFound: 404,
        PlatformBuildMissing: 422,
        PlatformUnavailable: 503,
        Unavailable: 502
    }
});
