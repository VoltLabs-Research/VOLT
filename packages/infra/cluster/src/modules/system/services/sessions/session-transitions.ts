import type { ReverseChannelOutboundMessage } from '@shared/contracts/channel/binary-messages';
import type { CommandResult } from '@voltstack/daemon-cluster-client';
import type { RuntimeError } from '@pollium/readable-contracts/errors';

export type SessionCommandResult = CommandResult<object | null>;

export interface SessionTransition {
    sessionId: string;
    transitionId: number;
}

export interface SessionTransitionCoordinator {
    beginSessionTransition(sessionId: string): SessionTransition | null;
    endSessionTransition(transition: SessionTransition): void;
    wasSessionTransitionCancelled(transition: SessionTransition): boolean;
    cleanupInteractiveSession(sessionId: string): void;
    touchSession(sessionId: string): void;
    forgetSessionActivity(sessionId: string): void;
    clearSessionActivityIfUntracked(sessionId: string): void;
    emitMessage(message: ReverseChannelOutboundMessage): void;
}


export const createSessionAttachFailureResult = (refusal: RuntimeError): SessionCommandResult => ({
    status: refusal.statusCode,
    error: refusal.message
});

// The session's own end frame carries the reason as text, the command's answer its code.
export const failSessionAttach = (
    coordinator: SessionTransitionCoordinator,
    sessionId: string,
    refusal: RuntimeError,
    reason: string
): SessionCommandResult => {
    coordinator.emitMessage({
        type: 'session-end',
        sessionId,
        error: reason
    });

    return createSessionAttachFailureResult(refusal);
};
