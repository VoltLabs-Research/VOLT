import { SocketConnectionStatus } from '@/modules/socket/utils/socket-connection-status';
import useSocketConnectionStatus from './use-socket-connection-status';
import { useEffect, useRef } from 'react';
import { sileo } from 'sileo';

// The first connect takes well under a second on every page load; saying so only flashed a toast.
// It is said once connecting has taken this long.
const SLOW_CONNECT_TOAST_DELAY_MS = 2_000;

const useSocketConnectionToast = (): void => {
    const connectionStatus = useSocketConnectionStatus();
    const toastIdRef = useRef<string | null>(null);
    const previousStatusRef = useRef<SocketConnectionStatus | null>(null);

    useEffect(() => {
        let slowConnectTimer: ReturnType<typeof setTimeout> | null = null;

        const dismissActiveToast = () => {
            if(toastIdRef.current){
                sileo.dismiss(toastIdRef.current);
                toastIdRef.current = null;
            }
        };

        if (connectionStatus === SocketConnectionStatus.Connected) {
            dismissActiveToast();

            if (
                previousStatusRef.current === SocketConnectionStatus.Reconnecting
                || previousStatusRef.current === SocketConnectionStatus.Error
            ) {
                sileo.success({ title: 'Reconnected to server' });
            }
        }

        if (connectionStatus === SocketConnectionStatus.Connecting) {
            dismissActiveToast();
            slowConnectTimer = setTimeout(() => {
                toastIdRef.current = sileo.show({
                    type: 'loading',
                    title: 'Establishing connection...',
                    duration: null
                });
            }, SLOW_CONNECT_TOAST_DELAY_MS);
        }

        if (connectionStatus === SocketConnectionStatus.Reconnecting) {
            dismissActiveToast();
            toastIdRef.current = sileo.show({
                type: 'loading',
                title: 'Connection lost. Reconnecting...',
                duration: null
            });
        }

        if (connectionStatus === SocketConnectionStatus.Error) {
            dismissActiveToast();
            toastIdRef.current = sileo.show({
                type: 'error',
                title: 'Unable to connect to server',
                duration: 5000
            });
        }

        if (connectionStatus === SocketConnectionStatus.Disconnected) {
            dismissActiveToast();
        }

        previousStatusRef.current = connectionStatus;

        return () => {
            if (slowConnectTimer) clearTimeout(slowConnectTimer);
            if (connectionStatus !== SocketConnectionStatus.Connected) {
                dismissActiveToast();
            }
        };
    }, [connectionStatus]);
};

export default useSocketConnectionToast;
