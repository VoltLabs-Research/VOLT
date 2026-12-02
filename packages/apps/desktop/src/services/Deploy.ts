import AppConfig from '@/services/AppConfig';
import SourceResolver from '@/services/SourceResolver';
import { composeDown, composePull, composeUp, containerEnvValue, removeVolumes, runningServiceId, type ComposeOptions } from '@/services/Stack';
import Bootstrap, { ProvisionAccount } from '@volt/local-stack/bootstrap';
import type { BootstrapState } from '@volt/local-stack/state';
import { ensureDockerReady, PreflightError, type PreflightStep } from '@/services/DockerPreflight';
import bus, { deployLog } from '@/services/EventBus';
import { PhaseSpec } from '@/types/events';
import { isUp, PROBE_PATH, webProbeUrl } from '@/shared/health';
import { existsSync } from 'node:fs';
import path from 'node:path';
import pWaitFor from 'p-wait-for';

const PREBUILT_SERVICES = ['volt-server', 'volt-client', 'cluster-daemon'];

interface DeployProps{
    composeFile: string;
    // Where deploy.sh keeps this deployment on the host. The server is told about it, with the
    // compose file, so it can run this same update for an owner who asks from the app.
    dataDir?: string;
    appConfig: AppConfig;
    sources: SourceResolver;
    account?: ProvisionAccount;
    withCluster?: boolean;
}

const errMessage = (err: unknown): string => (err instanceof Error ? err.message : String(err));

const waitForUrl = (url: string) =>
    pWaitFor(() => isUp(url), {
        interval: 500,
        timeout: 120_000
    });

const DOCKER_PHASES: PhaseSpec[] = [
    {
        id: 'docker',
        label: 'Check Docker'
    },
    {
        id: 'docker-install',
        label: 'Install Docker (this can take several minutes)'
    },
    {
        id: 'docker-start',
        label: 'Start Docker'
    }
];

const DOCKER_STEP_PHASE: Record<PreflightStep, string> = {
    install: 'docker-install',
    start: 'docker-start'
};

const START_PHASES: PhaseSpec[] = [
    {
        id: 'sources',
        label: 'Resolve sources'
    },
    {
        id: 'build',
        label: 'Build & start services'
    },
    {
        id: 'server',
        label: 'Wait for API server'
    },
    {
        id: 'bootstrap',
        label: 'Provision workspace'
    },
    {
        id: 'daemon',
        label: 'Start cluster daemon'
    },
    {
        id: 'web',
        label: 'Wait for web app'
    }
];

const STOP_PHASES: PhaseSpec[] = [
    {
        id: 'down',
        label: 'Stop services'
    }
];

const withDaemonEnv = (base: Record<string, string>, state: BootstrapState): Record<string, string> => ({
    ...base,
    TEAM_CLUSTER_ID: state.teamClusterId,
    DAEMON_PASS: state.daemonPassword
});

const markDone = (ids: string[]): void => {
    for(const id of ids) bus.emit('deploy:phase', {
        id,
        status: 'done'
    });
};

export default class Deploy{
    constructor(private readonly props: DeployProps){}

    get #withCluster(): boolean{
        return this.props.withCluster !== false;
    }

    async start(){
        await this.#ensureDocker();

        const env = await this.props.appConfig.getStackEnv();
        const serverOrigin = `http://localhost:${env.SERVER_PORT ?? '8100'}`;
        const apiProbe = `${serverOrigin}${PROBE_PATH}`;
        const webProbe = webProbeUrl(env);

        bus.emit('deploy:phases', { phases: START_PHASES });

        if(await this.#reuseRunningStack(apiProbe, webProbe, serverOrigin)) return;

        const { env: sources, changed, commit } = await this.#phase('sources', () => this.props.sources.resolve());
        const baseEnv = await this.#composeEnv(sources);
        const overlay = await this.#resolveImageOverlay(baseEnv);
        const mustBuild = overlay.length === 0 && changed;

        await this.#phase('build', () => composeUp(this.#compose(baseEnv, overlay), [], mustBuild));

        await this.#phase('server', () => waitForUrl(apiProbe));

        const state = await this.#phase('bootstrap', () => this.#bootstrap(serverOrigin));

        if(this.#withCluster){
            await this.#phase('daemon', () =>
                composeUp(this.#compose(withDaemonEnv(baseEnv, state), overlay), ['enrolled'], mustBuild));
        }

        await this.#phase('web', () => waitForUrl(webProbe));

        await commit();
    }

    async #reuseRunningStack(apiProbe: string, webProbe: string, serverOrigin: string): Promise<boolean>{
        if(!await isUp(apiProbe)) return false;
        if(!await isUp(webProbe)) return false;

        let running: ComposeOptions;
        try{
            running = this.#compose(await this.#composeEnv(await this.props.sources.resolveExisting()));
        }catch{
            return false;
        }

        const daemonId = this.#withCluster
            ? await runningServiceId(running, 'cluster-daemon', ['enrolled'])
            : null;
        if(this.#withCluster && !daemonId) return false;

        markDone(['sources', 'build', 'server']);

        const state = await this.#phase('bootstrap', () => this.#bootstrap(serverOrigin));

        if(daemonId && await containerEnvValue(daemonId, 'TEAM_CLUSTER_ID') !== state.teamClusterId){
            deployLog('stdout', '[stack] running daemon is attached to another cluster; reconciling');
            return false;
        }

        markDone(['daemon', 'web']);

        return true;
    }

    async resetAndRedeploy(){
        await this.#teardown(true);
        await this.props.appConfig.clearBootstrap();
        await this.start();
    }

    async update(){
        await this.#teardown(false);
        // The new release installs its own dependencies rather than reusing the previous one's.
        await removeVolumes([
            'volt_volt-server-node-modules',
            'volt_cluster-daemon-node-modules'
        ]).catch(() => {});
        await this.start();
    }

    #bootstrap(serverOrigin: string): Promise<BootstrapState>{
        return new Bootstrap({
            store: this.props.appConfig,
            log: deployLog,
            serverOrigin,
            account: this.props.account
        }).ensure();
    }

    async #teardown(volumes: boolean){
        bus.emit('deploy:phases', { phases: STOP_PHASES });
        await this.#phase('down', async () => {
            let sources: Record<string, string> = {};
            try{ sources = await this.props.sources.resolveExisting(); }catch{}

            const env = await this.#composeEnv(sources);
            const bootstrap = await this.props.appConfig.getBootstrap();
            const downEnv = bootstrap ? withDaemonEnv(env, bootstrap) : env;
            await composeDown(this.#compose(downEnv), ['enrolled'], volumes);
        });
    }

    #compose(env: Record<string, string>, overlayFiles: string[] = []): ComposeOptions{
        return {
            composeFile: this.props.composeFile,
            overlayFiles,
            env
        };
    }

    async #resolveImageOverlay(env: Record<string, string>): Promise<string[]>{
        if(await this.props.appConfig.getActiveDevMode()){
            deployLog('stdout', '[stack] dev mode: building from your working tree');
            return [];
        }

        const overlay = [path.join(path.dirname(this.props.composeFile), 'compose.images.yml')];
        if(!existsSync(overlay[0])) return [];

        deployLog('stdout', '[stack] pulling prebuilt images');

        const pulled = await composePull(this.#compose(env, overlay), PREBUILT_SERVICES, ['enrolled']);
        if(pulled) return overlay;

        deployLog('stderr', '[stack] prebuilt images unavailable; building from source instead');
        return [];
    }

    // Installing or starting Docker can take minutes, so each step it takes shows as its own phase
    // instead of a silent wait. The failure's phase carries no detail: the PreflightError says it in full.
    async #ensureDocker(): Promise<void>{
        bus.emit('deploy:phases', { phases: DOCKER_PHASES });
        let current = 'docker';
        bus.emit('deploy:phase', {
            id: current,
            status: 'running'
        });

        try{
            const status = await ensureDockerReady((step) => {
                markDone([current]);
                current = DOCKER_STEP_PHASE[step];
                bus.emit('deploy:phase', {
                    id: current,
                    status: 'running'
                });
            });
            if(!status.ok) throw new PreflightError(status);
        }catch(err){
            bus.emit('deploy:phase', {
                id: current,
                status: 'error'
            });
            throw err;
        }
        markDone([current]);
    }

    async #phase<T>(id: string, fn: () => Promise<T>): Promise<T>{
        bus.emit('deploy:phase', {
            id,
            status: 'running'
        });
        try{
            const result = await fn();
            bus.emit('deploy:phase', {
                id,
                status: 'done'
            });
            return result;
        }catch(err){
            bus.emit('deploy:phase', {
                id,
                status: 'error',
                detail: errMessage(err)
            });
            throw err;
        }
    }

    async #composeEnv(sources: Record<string, string>): Promise<Record<string, string>>{
        const userEnv = await this.props.appConfig.getStackEnv();
        return {
            ...userEnv,
            ...sources,
            ...(this.props.dataDir ? {
                VOLT_DEPLOY_DATA: this.props.dataDir,
                VOLT_COMPOSE_FILE: path.resolve(this.props.composeFile)
            } : {})
        };
    }
};
