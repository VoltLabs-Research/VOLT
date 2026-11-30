import { useCallback, useEffect, useState } from 'react';
import { fetchQuery, useQuery } from '@pollium/readable-react/query/useQuery';
import { aiRoutes } from '@volt/contracts/modules/ai/routes';
import { aiCopy } from '@/modules/ai/i18n/errors';
import { chatHub } from '@/modules/ai/store/chat-hub';
import { mergeMessages, toUIMessage } from '@/modules/ai/utils/transcript';
import { ErrorSurface } from '@/shared/contracts/errors';
import { reportError } from '@/shared/errors/core/report-error';
import type { ChatSession } from '@/modules/ai/hooks/use-chat-session';
import type { PageOf } from '@pollium/readable-contracts/http';

const WINDOW_SIZE = 40;

export interface Transcript {
    loading: boolean;
    error: Error | null;
    hasEarlier: boolean;
    loadingEarlier: boolean;
    loadEarlier: () => void;
    reload: () => void;
}

const hasMoreAfter = ({ items, meta }: PageOf<unknown>): boolean => meta.offset + items.length < meta.total;

// How far back the reader has gone. Page 1 alone reads hasMore from the observed latest window.
interface Reach {
    conversationId: string;
    page: number;
    hasMore: boolean;
    loading: boolean;
}

const startOf = (conversationId: string): Reach => ({
    conversationId,
    page: 1,
    hasMore: false,
    loading: false
});

// The server pages newest first, so page 1 is the end of the conversation. It stays observed, to be
// refetched when a rejoin missed a stored reply; earlier windows are fetched once and merged into
// what the session already shows, never replacing it.
const useTranscript = (teamId: string, conversationId: string, session: Pick<ChatSession, 'setMessages'>): Transcript => {
    const { setMessages } = session;
    const [reach, setReach] = useState(() => startOf(conversationId));
    if (reach.conversationId !== conversationId) setReach(startOf(conversationId));

    const reached = reach.conversationId === conversationId ? reach : startOf(conversationId);
    const windowAt = useCallback((page: number) => ({
        path: { teamId, conversationId },
        query: { limit: WINDOW_SIZE, offset: (page - 1) * WINDOW_SIZE }
    }), [teamId, conversationId]);

    const latest = useQuery(aiRoutes.listMessages, windowAt(1), {
        staleMs: 0,
        keepMs: 0
    });

    useEffect(() => {
        const loaded = latest.data;
        if (loaded === null) return;

        setMessages((current) => mergeMessages(current, loaded.items.map(toUIMessage)));
        chatHub.ready(conversationId);
    }, [conversationId, latest.data, setMessages]);

    // A transcript that failed to load still lets a live turn show what it says.
    useEffect(() => {
        if (latest.error !== undefined) chatHub.ready(conversationId);
    }, [conversationId, latest.error]);

    // Merged whether or not it changed: the copy on screen may hold parts of a turn cut off by the
    // lost connection, which the stored copy drops and the resumed replay streams again.
    useEffect(() => chatHub.onReconcile((reconciled) => {
        if (reconciled !== conversationId) return;

        fetchQuery(aiRoutes.listMessages, windowAt(1), { staleMs: 0 }).then((data) => {
            setMessages((current) => mergeMessages(current, data.items.map(toUIMessage)));
        }).catch(() => undefined).finally(() => chatHub.ready(conversationId));
    }), [conversationId, setMessages, windowAt]);

    const hasEarlier = reached.page === 1 ? (latest.data !== null && hasMoreAfter(latest.data)) : reached.hasMore;

    const loadEarlier = (): void => {
        if (!hasEarlier || reached.loading) return;

        const page = reached.page + 1;
        const ownReach = (update: (current: Reach) => Reach) => setReach((current) => (
            current.conversationId === conversationId ? update(current) : current
        ));

        ownReach((current) => ({
            ...current,
            loading: true
        }));
        fetchQuery(aiRoutes.listMessages, windowAt(page), { staleMs: 0 }).then((loaded) => {
            setMessages((current) => mergeMessages(current, loaded.items.map(toUIMessage)));
            ownReach(() => ({
                conversationId,
                page,
                hasMore: hasMoreAfter(loaded),
                loading: false
            }));
        }).catch((error: unknown) => {
            ownReach((current) => ({
                ...current,
                loading: false
            }));
            reportError(error, {
                surface: ErrorSurface.Toast,
                fallbackTitle: 'Failed to load earlier messages',
                copy: aiCopy
            });
        });
    };

    return {
        loading: latest.loading && latest.data === null,
        error: latest.error ?? null,
        hasEarlier,
        loadingEarlier: reached.loading,
        loadEarlier,
        reload: () => {
            setReach(startOf(conversationId));
            latest.reload();
        }
    };
};

export default useTranscript;
