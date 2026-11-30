import { scriptingCopy } from '@/modules/scripting/i18n/errors';
import { resolveErrorTitle } from '@/shared/errors/core/report-error';
import type { GetScriptingSessionStatusResponse } from '@volt/contracts/modules/scripting/domain';

interface WaitForReadyScriptingSessionOptions {
    isCancelled?: () => boolean;
};

interface ScriptingSessionLoader {
    createSession: () => Promise<GetScriptingSessionStatusResponse>;
    readSession: (session: GetScriptingSessionStatusResponse) => Promise<GetScriptingSessionStatusResponse>;
};

interface WaitForReadyScriptingSessionResult {
    session: GetScriptingSessionStatusResponse;
    timedOut: boolean;
};

const JUPYTER_SESSION_POLL_INTERVAL_MS = 2_000;
const JUPYTER_SESSION_TIMEOUT_MS = 120_000;
const JUPYTER_START_ERROR_MESSAGE = 'Failed to start Jupyter';

export const JUPYTER_SESSION_PENDING_MESSAGE = 'Jupyter is still starting. Please wait a moment.';
export const JUPYTER_SESSION_TIMEOUT_MESSAGE = 'Jupyter is still starting. Please retry in a moment.';

const sleep = (delayMs: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, delayMs));

const getRemainingTimeMs = (deadlineMs: number): number => Math.max(0, deadlineMs - Date.now());

const readSessionWithinDeadline = async (
    readSession: () => Promise<GetScriptingSessionStatusResponse>,
    deadlineMs: number
): Promise<GetScriptingSessionStatusResponse | null> => {
    const remainingTimeMs = getRemainingTimeMs(deadlineMs);
    if (remainingTimeMs === 0) {
        return null;
    }

    return Promise.race([
        readSession(),
        sleep(remainingTimeMs).then(() => null)
    ]);
};

export const startAndWaitForReadyScriptingSession = async (
    { createSession, readSession }: ScriptingSessionLoader,
    { isCancelled }: WaitForReadyScriptingSessionOptions = {}
): Promise<WaitForReadyScriptingSessionResult> => {
    let lastSession = await createSession();
    if (lastSession.jupyter.ready || isCancelled?.()) {
        return {
            session: lastSession,
            timedOut: false
        };
    }

    const deadlineMs = Date.now() + JUPYTER_SESSION_TIMEOUT_MS;

    while (getRemainingTimeMs(deadlineMs) > 0) {
        if (isCancelled?.()) {
            break;
        }

        if (isCancelled?.()) {
            break;
        }

        await sleep(Math.min(JUPYTER_SESSION_POLL_INTERVAL_MS, getRemainingTimeMs(deadlineMs)));

        if (isCancelled?.()) {
            break;
        }

        const session = await readSessionWithinDeadline(() => readSession(lastSession), deadlineMs);
        if (!session) {
            return {
                session: lastSession,
                timedOut: true
            };
        }

        lastSession = session;
        if (lastSession.jupyter.ready) {
            return {
                session: lastSession,
                timedOut: false
            };
        }
    }

    return {
        session: lastSession,
        timedOut: true
    };
};

// A refusal's message is its code, so it is described by the scripting copy, never shown as it is.
export const getJupyterStartErrorMessage = (error: unknown): string => {
    return resolveErrorTitle(error, JUPYTER_START_ERROR_MESSAGE, scriptingCopy);
};
