export interface PhaseSpec{
    id: string;
    label: string;
}

export interface AppEvents{
    'deploy:log': {
        stream: 'stdout' | 'stderr';
        line: string;
    },
    'deploy:phases': {
        phases: PhaseSpec[];
    },
    'deploy:phase': {
        id: string;
        status: 'running' | 'done' | 'error';
        detail?: string;
    }
};
