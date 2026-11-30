import { useCallback, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import type { UseFormReturn } from 'react-hook-form';
import { sileo } from 'sileo';
import { pluginCopy } from '@/modules/plugin/i18n/errors';
import { uploadClusterObjectParts } from '@/shared/api/cluster-object-upload';
import { pluginRoutes } from '@volt/contracts/modules/plugin/routes';
import { call } from '@pollium/readable-react/http/call';
import { useMutation } from '@pollium/readable-react/query/useMutation';
import type { BinaryUploadResult } from '@volt/contracts/modules/plugin/plugin';
import { usePluginBuilderStore } from '@/modules/plugin/store/plugin/use-plugin-builder-store';
import { useSelectedTeamId } from '@/modules/team/hooks/team/use-selected-team';
import { isAccessDeniedError, reportError, resolveErrorTitle } from '@/shared/errors/core/report-error';
import { ErrorSurface } from '@/shared/contracts/errors';
import { showPromise } from '@/shared/ui/hooks/toast';
import { useSearchParams } from 'react-router-dom';
import type { EntrypointEditorFormValues } from './schema';

const UPLOAD_ACCESS_DENIED_MESSAGE = 'You do not have permission to upload binaries';
const DELETE_ACCESS_DENIED_MESSAGE = 'You do not have permission to delete binaries';

// The api hands out a signed url, the file goes there in one part, and a commit records it on the plugin.
const uploadBinary = async (pluginId: string, file: File, onProgress: (share: number) => void): Promise<BinaryUploadResult> => {
    const target = await call(pluginRoutes.uploadBinary, {
        path: { pluginId },
        body: { fileName: file.name, size: file.size, ...(file.type ? { type: file.type } : {}) }
    });

    let uploadedBytes = 0;
    await uploadClusterObjectParts({
        file,
        parts: [{ url: target.uploadUrl, offset: 0, size: file.size }],
        concurrency: 1,
        onProgress: (delta) => {
            uploadedBytes += delta;
            onProgress(Math.min(1, uploadedBytes / file.size));
        }
    });

    return call(pluginRoutes.commitBinaryUpload, {
        path: { pluginId },
        body: { objectPath: target.objectPath, fileName: target.fileName, size: target.size }
    });
};

const useEntrypointBinaryActions = (
    nodeId: string,
    form: UseFormReturn<EntrypointEditorFormValues>
) => {
    const [searchParams] = useSearchParams();
    const currentPluginId = searchParams.get('id');
    const selectedTeamId = useSelectedTeamId();
    const updateNodeData = usePluginBuilderStore((state) => state.updateNodeData);
    const deleteBinaryMutation = useMutation(pluginRoutes.removeBinary);

    const [isUploading, setIsUploading] = useState(false);
    const [uploadProgress, setUploadProgress] = useState(0);
    const [uploadError, setUploadError] = useState<string | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const updateEntrypointData = useCallback((data: EntrypointEditorFormValues) => {
        form.reset(data);
        updateNodeData(nodeId, { entrypoint: data });
    }, [form, nodeId, updateNodeData]);

    const setAccessDeniedError = useCallback((error: unknown, fallbackMessage: string) => {
        const userError = reportError(error, {
            surface: ErrorSurface.Toast,
            fallbackTitle: fallbackMessage,
            copy: pluginCopy
        });
        setUploadError(userError.title || fallbackMessage);
    }, []);

    const handleFileSelect = useCallback(async (event: ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];

        if (!file) {
            return;
        }

        if (!currentPluginId) {
            setUploadError('Please save the plugin first before uploading a binary');
            return;
        }

        if (!selectedTeamId) {
            setUploadError('Select a team before uploading a binary');
            return;
        }

        setIsUploading(true);
        setUploadProgress(0);
        setUploadError(null);

        try {
            const result = await uploadBinary(currentPluginId, file, (progress) => setUploadProgress(Math.round(progress * 100)));

            const currentValues = form.getValues();
            updateEntrypointData({
                ...currentValues,
                binary: file.name,
                binaryObjectPath: result.objectPath,
                binaryFileName: result.fileName,
                binaryHash: result.binaryHash
            });
            setUploadProgress(100);
            sileo.success({ title: 'Binary uploaded successfully' });
        } catch (error) {
            if (isAccessDeniedError(error)) {
                setAccessDeniedError(error, UPLOAD_ACCESS_DENIED_MESSAGE);
                return;
            }

            setUploadError(resolveErrorTitle(error, 'Failed to upload binary', pluginCopy));
        } finally {
            setIsUploading(false);
        }
    }, [currentPluginId, selectedTeamId, form, updateEntrypointData, setAccessDeniedError]);

    const handleRemoveBinary = useCallback(async () => {
        const currentValues = form.getValues();

        if (!currentPluginId || !currentValues.binaryObjectPath) {
            return;
        }

        try {
            await showPromise(deleteBinaryMutation.run({ path: { pluginId: currentPluginId } }), {
                loading: { title: 'Removing binary...' },
                success: { title: 'Binary removed' },
                error: { title: 'Failed to remove binary' },
                copy: pluginCopy
            });

            updateEntrypointData({
                ...currentValues,
                binary: '',
                binaryObjectPath: undefined,
                binaryFileName: undefined,
                binaryHash: undefined
            });
        } catch (error) {
            if (isAccessDeniedError(error)) {
                setAccessDeniedError(error, DELETE_ACCESS_DENIED_MESSAGE);
                return;
            }

            setUploadError(resolveErrorTitle(error, 'Failed to delete binary', pluginCopy));
        }
    }, [currentPluginId, form, deleteBinaryMutation, updateEntrypointData, setAccessDeniedError]);

    const triggerFileSelect = useCallback(() => {
        fileInputRef.current?.click();
    }, []);

    return {
        currentPluginId,
        fileInputRef,
        handleFileSelect,
        handleRemoveBinary,
        triggerFileSelect,
        isUploading,
        uploadProgress,
        uploadError
    };
};

export default useEntrypointBinaryActions;
