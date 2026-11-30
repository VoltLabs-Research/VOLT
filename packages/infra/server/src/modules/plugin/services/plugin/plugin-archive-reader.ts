import { isRecord } from '@shared/utilities/type-guards';
import unzipper from 'unzipper';
import type { IWorkflow } from '@volt/contracts/modules/plugin/workflow';
import { PluginErrors } from '@volt/contracts/modules/plugin/errors';

interface PluginArchiveContents {
    workflowProps: IWorkflow;
    binaryFile?: unzipper.File;
}

const detectArchiveRootPrefix = (paths: string[]): string => {
    const topLevelSegments = new Set(
        paths.map((entryPath) => entryPath.split('/')[0]).filter((segment) => segment.length > 0)
    );

    if (topLevelSegments.size !== 1) {
        return '';
    }

    const [onlySegment] = [...topLevelSegments];
    const isWrapperDir = paths.some((entryPath) => entryPath.startsWith(`${onlySegment}/`));
    return isWrapperDir ? `${onlySegment}/` : '';
};

export const isWorkflowProps = (value: unknown): value is IWorkflow => {
    return isRecord(value) && Array.isArray(value.nodes) && Array.isArray(value.edges);
};

export const readPluginArchive = async (fileBuffer: Buffer): Promise<PluginArchiveContents> => {
    let directory: unzipper.CentralDirectory;

    try {
        directory = await unzipper.Open.buffer(fileBuffer);
    } catch {
        throw PluginErrors.ArchiveInvalid();
    }

    const archivePrefix = detectArchiveRootPrefix(directory.files.map((file) => file.path));
    const pluginJsonFile = directory.files.find((file) => file.path === `${archivePrefix}plugin.json`);
    if (!pluginJsonFile) {
        throw PluginErrors.ArchiveInvalid();
    }

    let importData: unknown;

    try {
        importData = JSON.parse((await pluginJsonFile.buffer()).toString('utf-8'));
    } catch {
        throw PluginErrors.ArchiveInvalid();
    }

    if (!isRecord(importData) || !isWorkflowProps(importData.workflow)) {
        throw PluginErrors.ArchiveInvalid();
    }

    return {
        workflowProps: importData.workflow,
        binaryFile: directory.files.find((file) => {
            return file.path.startsWith(`${archivePrefix}binary/`)
                && file.path !== `${archivePrefix}binary/`
                && file.type !== 'Directory';
        })
    };
};
