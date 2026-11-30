import useSocket from '@/modules/socket/hooks/use-socket';
import { invalidate } from '@pollium/readable-react/query/useMutation';
import { useEffect, useRef } from 'react';
import type { Endpoint } from '@pollium/readable-contracts/routing';

type Resource = Pick<Endpoint, 'path'>;

interface SocketRefreshOptions {
    enabled?: boolean;
    // Whether a frame concerns what is on screen; every frame does when unset.
    matches?: (payload: unknown) => boolean;
}

// A burst of frames (a member removed from five teams at once) refreshes once.
const DEBOUNCE_MS = 150;

/**
 * Refreshes readable-react answers when the socket says what they hold changed. The events are
 * socket.io's until the gateways wave moves them onto useChannel.
 */
const useSocketRefresh = (
    events: readonly string[],
    resources: readonly Resource[],
    { enabled = true, matches }: SocketRefreshOptions = {}
): void => {
    const socketService = useSocket();
    const resourcesRef = useRef(resources);
    const matchesRef = useRef(matches);
    resourcesRef.current = resources;
    matchesRef.current = matches;
    const eventsKey = events.join('|');

    useEffect(() => {
        if (!enabled) return;

        let timer: ReturnType<typeof setTimeout> | null = null;
        const schedule = (payload: unknown) => {
            if (matchesRef.current && !matchesRef.current(payload)) return;
            if (timer) return;
            timer = setTimeout(() => {
                timer = null;
                void invalidate(...resourcesRef.current);
            }, DEBOUNCE_MS);
        };

        socketService.connect().catch(() => undefined);
        const unsubscribers = eventsKey.split('|').map((event) => socketService.on(event, schedule));

        return () => {
            if (timer) clearTimeout(timer);
            unsubscribers.forEach((unsubscribe) => unsubscribe());
        };
    }, [enabled, eventsKey, socketService]);
};

export default useSocketRefresh;
