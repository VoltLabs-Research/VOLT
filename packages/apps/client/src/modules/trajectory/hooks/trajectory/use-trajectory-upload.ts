import { refreshTrajectories } from './refresh';
import { trajectoryModuleCopy } from '@/modules/trajectory/i18n/errors';
import { ErrorSurface } from '@/shared/contracts/errors';
import { isApiError, markApiErrorHandled, reportError } from '@/shared/errors/core/report-error';
import {
    describeSkippedUploadFiles,
    filterUploadableTrajectoryFiles
} from '@/modules/trajectory/utils/upload-file-filter';
import { call } from '@pollium/readable-react/http/call';
import { trajectoryRoutes } from '@volt/contracts/modules/trajectory/routes';
import { uploadClusterObjectParts } from '@/shared/api/cluster-object-upload';
import { session as authSession } from '@pollium/readable-react/session/session';
import { sileo } from 'sileo';
import { useCallback, useRef, useState } from 'react';
import type { CreateTrajectoryUploadSessionResponse } from '@volt/contracts/modules/trajectory/domain';
import type { FileWithPath } from '@/shared/utils/file';
import type { SileoOptions } from 'sileo';

const UPLOAD_SUCCESS_TITLE = 'Upload received, processing started';
const UPLOAD_ERROR_TITLE = 'Failed to upload trajectory';
const UPLOAD_ERROR_DESCRIPTION = 'Please check your files and try again.';
const NOTHING_TO_UPLOAD_TITLE = 'Nothing to upload';
const NOTHING_TO_UPLOAD_DESCRIPTION = 'Every selected file was empty or a system file.';
const SKIPPED_FILES_TITLE = 'Some files were skipped';
const COMMIT_RETRY_DELAYS_MS = [1_000, 2_000, 4_000];

interface UseTrajectoryUploadResult {
    uploadTrajectory: (files: FileWithPath[], folderName: string) => Promise<void>;
    isUploading: boolean;
}

type UploadToastOptions = SileoOptions & { id: string };

const showUploadToast = (options: UploadToastOptions): string => sileo.show(options);
const succeedUploadToast = (options: UploadToastOptions): string => sileo.success(options);
const failUploadToast = (options: UploadToastOptions): string => sileo.error(options);

const buildUploadingTitle = (name: string, percent: number): string => `Uploading ${name} (${percent}%)`;

const createUploadId = (): string => {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }

    return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
};

const getTotalBytes = (files: FileWithPath[]): number => {
    return files.reduce((total, { file }) => total + file.size, 0);
};

const getUploadDisplayName = (files: FileWithPath[], folderName: string): string => {
    if (files.length === 1) {
        return files[0].file.name;
    }

    if (folderName && !folderName.startsWith('upload_')) {
        return `${folderName} (${files.length} files)`;
    }

    const firstFileName = files[0]?.file.name ?? 'Trajectory upload';
    return `${firstFileName} + ${files.length - 1} more`;
};

const sleep = (ms: number): Promise<void> => new Promise((resolve) => {
    globalThis.setTimeout(resolve, ms);
});

// A commit that never arrived, or whose token expired during a long upload, goes again with the
// token the upload started with.
const isRetriableCommitError = (error: unknown): boolean => {
    return isApiError(error) && (error.isNetworkError || error.status === 401);
};

// The upload's own token, so a commit after a long upload goes with the session it started in.
const bearer = (token: string | null) => token ? { Authorization: `Bearer ${token}` } : undefined;

export default function useTrajectoryUpload(folderId?: string | null): UseTrajectoryUploadResult {
    const [isUploading, setIsUploading] = useState(false);
    const activeUploadsRef = useRef(0);

    const uploadTrajectory = useCallback(async (selectedFiles: FileWithPath[], folderName: string) => {
        if (selectedFiles.length === 0) return;

        const filtered = filterUploadableTrajectoryFiles(selectedFiles);
        const files = filtered.files;
        const skippedNotice = describeSkippedUploadFiles(filtered);

        if (files.length === 0) {
            sileo.error({
                title: NOTHING_TO_UPLOAD_TITLE,
                description: NOTHING_TO_UPLOAD_DESCRIPTION
            });
            return;
        }

        if (skippedNotice) {
            sileo.warning({
                title: SKIPPED_FILES_TITLE,
                description: skippedNotice
            });
        }

        const uploadId = createUploadId();
        const totalBytes = getTotalBytes(files);
        const displayName = getUploadDisplayName(files, folderName);

        activeUploadsRef.current += 1;
        setIsUploading(true);
        showUploadToast({
            id: uploadId,
            type: 'loading',
            title: buildUploadingTitle(displayName, 0),
            duration: null
        });

        let session: CreateTrajectoryUploadSessionResponse | null = null;
        const authTokenSnapshot = authSession.token;
        let commitStarted = false;

        try {
            session = await call(trajectoryRoutes.createUploadSession, {
                body: {
                    name: folderName,
                    ...(folderId ? { folderId } : {}),
                    files: files.map(({ file }) => ({
                        name: file.name,
                        size: file.size,
                        ...(file.type ? { type: file.type } : {})
                    }))
                }
            });
            // The new trajectory shows in the listing as it uploads.
            void refreshTrajectories();
            const { uploadSession } = session;
            let uploadedBytes = 0;
            let lastReportedPercent = 0;

            await Promise.all(uploadSession.files.map(async (sessionFile) => {
                const sourceFile = files[sessionFile.index]?.file;
                if (!sourceFile) {
                    throw new Error(`Missing local file for upload index ${sessionFile.index}`);
                }

                await uploadClusterObjectParts({
                    file: sourceFile,
                    parts: sessionFile.parts,
                    scopeId: uploadId,
                    onProgress: (delta) => {
                        uploadedBytes = Math.min(totalBytes, uploadedBytes + delta);
                        const percent = totalBytes > 0
                            ? Math.min(100, Math.floor((uploadedBytes / totalBytes) * 100))
                            : 100;
                        if (percent === lastReportedPercent) {
                            return;
                        }

                        lastReportedPercent = percent;
                        showUploadToast({
                            id: uploadId,
                            type: 'loading',
                            title: buildUploadingTitle(displayName, percent),
                            duration: null
                        });
                    }
                });
            }));

            commitStarted = true;
            let commitError: unknown;

            for (let attempt = 0; attempt <= COMMIT_RETRY_DELAYS_MS.length; attempt += 1) {
                try {
                    await call(trajectoryRoutes.commitUploadSession, {
                        path: { uploadSessionId: uploadSession.id },
                        headers: bearer(authTokenSnapshot),
                        timeoutMs: 0
                    });
                    commitError = undefined;
                    break;
                } catch (error) {
                    commitError = error;
                    const hasMoreAttempts = attempt < COMMIT_RETRY_DELAYS_MS.length;
                    if (!hasMoreAttempts || !isRetriableCommitError(error)) {
                        break;
                    }

                    await sleep(COMMIT_RETRY_DELAYS_MS[attempt]);
                }
            }

            if (commitError) {
                throw commitError;
            }

            succeedUploadToast({
                id: uploadId,
                title: UPLOAD_SUCCESS_TITLE,
                description: displayName
            });
        } catch (error) {
            if (session && !commitStarted) {
                await call(trajectoryRoutes.cancelUploadSession, {
                    path: { uploadSessionId: session.uploadSession.id },
                    headers: bearer(authTokenSnapshot)
                }).catch(() => undefined);
            }

            const userError = reportError(error, {
                surface: ErrorSurface.Silent,
                fallbackTitle: UPLOAD_ERROR_TITLE,
                fallbackDescription: UPLOAD_ERROR_DESCRIPTION,
                copy: trajectoryModuleCopy
            });
            markApiErrorHandled(error);

            failUploadToast({
                id: uploadId,
                title: userError.title || UPLOAD_ERROR_TITLE,
                description: userError.description || UPLOAD_ERROR_DESCRIPTION
            });
        } finally {
            activeUploadsRef.current = Math.max(0, activeUploadsRef.current - 1);
            setIsUploading(activeUploadsRef.current > 0);
        }
    }, [folderId]);

    return {
        uploadTrajectory,
        isUploading
    };
}
