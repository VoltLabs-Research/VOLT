import { analysisCopy } from '@/modules/analysis/i18n/errors';
import { isAccessDeniedError } from '@/shared/errors/core/report-error';
import { showPromise } from '@/shared/ui/hooks/toast';
import { useMutation } from '@pollium/readable-react/query/useMutation';
import { analysisRoutes } from '@volt/contracts/modules/analysis/routes';
import { useCallback } from 'react';

const getRetryFailedFramesSuccessTitle = (retriedFrames: number): string => {
    if (retriedFrames === 0) {
        return 'No failed frames found to retry';
    }

    let frameLabel = 'failed frame';
    if (retriedFrames > 1) {
        frameLabel = 'failed frames';
    }

    return `Queued ${retriedFrames} ${frameLabel} for retry`;
};

const useRetryFailedFrames = () => {
    // The retry's branch refreshes the team's analyses, the canvas's included.
    const { run } = useMutation(analysisRoutes.retryFailedFrames);

    const retryFailedFrames = useCallback(async (analysisId: string) => {
        try {
            return await showPromise(
                run({ path: { analysisId } }),
                {
                    loading: { title: 'Retrying failed frames...' },
                    success: (result) => ({ title: getRetryFailedFramesSuccessTitle(result.retriedFrames) }),
                    error: { title: 'Failed to retry frames' },
                    copy: analysisCopy
                }
            );
        } catch (error: unknown) {
            if (isAccessDeniedError(error)) return;
            throw error;
        }
    }, [run]);

    return retryFailedFrames;
};

export default useRetryFailedFrames;
