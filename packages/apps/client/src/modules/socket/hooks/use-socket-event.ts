import socketService from '@/modules/socket/services/socket-service';
import { useEffect, useRef } from 'react';

interface UseSocketEventOptions {
    enabled?: boolean;
};

const useSocketEvent = <T = unknown>(
    event: string,
    callback: (data: T) => void,
    options: UseSocketEventOptions = {}
): void => {
    const { enabled = true } = options;
    const callbackRef = useRef(callback);

    callbackRef.current = callback;

    useEffect(() => {
        if(!enabled) {
            return;
        }

        socketService.connect().catch(() => undefined);

        const handler = (data: T): void => {
            callbackRef.current(data);
        };

        const unsubscribe = socketService.on(event, handler);

        return () => {
            unsubscribe();
        };
    }, [event, enabled]);
};

export default useSocketEvent;
