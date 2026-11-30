import { useCallback } from 'react';
import { analysisCopy } from '@/modules/analysis/i18n/errors';
import { analysisRoutes } from '@volt/contracts/modules/analysis/routes';
import { useMutation } from '@pollium/readable-react/query/useMutation';
import { showPromise } from '@/shared/ui/hooks/toast';
import type { RetryFailedFramesResponse } from '@volt/contracts/modules/analysis/domain';

const useRetryJobAnalysis = () => {
    // Its branch refreshes the team's analyses, the canvas's by-trajectory reads included.
    const { run } = useMutation(analysisRoutes.retryFailedFrames);

    return useCallback(async (analysisId: string): Promise<RetryFailedFramesResponse | null> => {
        try {
            return await showPromise(
                run({ path: { analysisId } }),
                {
                    loading: { title: 'Retrying failed frames...' },
                    success: (result) => {
                        let title = 'No failed frames found to retry';

                        if (result && result.retriedFrames !== 0) {
                            const suffix = result.retriedFrames > 1 ? 's' : '';
                            title = `Queued ${result.retriedFrames} failed frame${suffix} for retry`;
                        }

                        return { title };
                    },
                    error: { title: 'Failed to retry frames' },
                    copy: analysisCopy
                }
            );
        } catch {
            return null;
        }
    }, [run]);
};

export default useRetryJobAnalysis;
