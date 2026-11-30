export type RuntimeLifecycleEventType =
    | 'starting'
    | 'services-ready'
    | 'heartbeat-succeeded'
    | 'heartbeat-failed'
    | 'cloud-socket-connected'
    | 'cloud-socket-disconnected'
    | 'uninstall-requested'
    | 'uninstall-completed'
    | 'uninstall-failed'
    | 'update-requested'
    | 'update-completed'
    | 'update-failed';

export interface RuntimeLifecycleEvent {
    type: RuntimeLifecycleEventType;
    teamClusterId: string;
    timestamp: string;
    connectedToCloud: boolean;
    details?: string;
};
