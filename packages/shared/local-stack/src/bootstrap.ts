import { LOCAL_DEFAULTS } from './defaults';
import ServerApi, { HttpError } from './server-api';
import type { BootstrapState, BootstrapStore, ProvisioningLog } from './state';
import type { ErrorCode } from '@pollium/readable-contracts/errors';
import type { PageOf } from '@pollium/readable-contracts/http';
import type { TeamClusterErrors } from '@volt/contracts/modules/cluster/errors';
import { authRoutes } from '@volt/contracts/modules/auth/routes';
import { teamClusterRoutes } from '@volt/contracts/modules/cluster/routes';
import { teamRoutes } from '@volt/contracts/modules/team/routes';

export interface ProvisionAccount{
    fullName: string;
    email: string;
    password: string;
    teamName: string;
    clusterName: string;
    autoJoinNewUsers?: boolean;
}

interface BootstrapProps{
    store: BootstrapStore;
    serverOrigin: string;
    log: ProvisioningLog;
    account?: ProvisionAccount;
}

interface AuthResponse{
    token: string;
    user: { _id: string };
}

interface TeamResponse{
    _id: string;
}

interface TeamClusterResponse{
    teamCluster: { _id: string };
}

interface ClusterCredentials{
    teamClusterId: string;
    daemonPassword: string;
}

// A local account has one cluster, and one more each time the stack lost the secrets it encrypted
// the previous one with.
const CLUSTER_SCAN_LIMIT = 100;

const SESSION_RENEWAL_MS = 24 * 60 * 60 * 1000;

// What is left of a session token's life, from its `exp`; zero when it can't be read.
const sessionLifetimeMs = (token: string): number => {
    try{
        const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) as { exp?: unknown };
        return typeof payload.exp === 'number' ? payload.exp * 1000 - Date.now() : 0;
    }catch{
        return 0;
    }
};

const CLUSTER_CREDENTIALS_UNREADABLE: ErrorCode<typeof TeamClusterErrors> = 'TeamCluster::CredentialsUnreadable';

export default class Bootstrap{
    readonly #api: ServerApi;

    constructor(private readonly props: BootstrapProps){
        this.#api = new ServerApi(props.serverOrigin);
    }

    async ensure(): Promise<BootstrapState>{
        const existing = await this.props.store.getBootstrap();
        if(existing){
            // A launch keeps the session it already has while it has a day left: signing in on every
            // launch left one more session behind each time, and the sessions list grew with every
            // start of the app.
            if(sessionLifetimeMs(existing.authToken) > SESSION_RENEWAL_MS && await this.#isSessionValid(existing.authToken)){
                return existing;
            }
            try{
                const session = await this.#acquireSession(existing.email, existing.password);
                const next: BootstrapState = {
                    ...existing,
                    authToken: session.token
                };
                await this.props.store.setBootstrap(next);
                return next;
            }catch(err){
                this.props.log('stdout', `[bootstrap] re-signIn failed (${(err as Error).message}); running full bootstrap`);
                await this.props.store.clearBootstrap();
            }
        }

        return this.#fullBootstrap();
    }

    async #fullBootstrap(): Promise<BootstrapState>{
        const acc = this.props.account;
        const email = acc?.email ?? LOCAL_DEFAULTS.email;
        const password = acc?.password ?? LOCAL_DEFAULTS.password;
        const [firstName, ...rest] = (acc?.fullName ?? LOCAL_DEFAULTS.fullName).trim().split(/\s+/);

        let auth: AuthResponse;
        let reused = false;
        try{
            this.props.log('stdout', `[bootstrap] creating user ${email}`);
            auth = await this.#signUp(email, password, firstName, rest.join(' '));
        }catch(err){
            if(err instanceof HttpError && err.status === 409){
                this.props.log('stdout', `[bootstrap] user ${email} exists; signing in`);
                auth = await this.#acquireSession(email, password);
                reused = true;
            }else{
                throw err;
            }
        }

        const teamName = acc?.teamName ?? LOCAL_DEFAULTS.teamName;
        const team = reused
            ? await this.#findOrCreateTeam(auth.token, teamName)
            : await this.#createTeam(auth.token, teamName);

        if(acc?.autoJoinNewUsers){
            this.props.log('stdout', '[bootstrap] enabling auto-join for new users');
            await this.#setDefaultTeamForNewUsers(auth.token, team._id);
        }

        const clusterName = acc?.clusterName ?? LOCAL_DEFAULTS.clusterName;
        const { teamClusterId, daemonPassword } = reused
            ? await this.#findOrCreateCluster(auth.token, team._id, clusterName, password)
            : await this.#createClusterWithCredentials(auth.token, team._id, clusterName, password);

        const state: BootstrapState = {
            done: true,
            email,
            password,
            userId: auth.user._id,
            teamId: team._id,
            teamClusterId,
            authToken: auth.token,
            daemonPassword
        };

        await this.props.store.setBootstrap(state);
        return state;
    }

    async #isSessionValid(token: string): Promise<boolean>{
        try{
            await this.#api.request(authRoutes.getMyAccount, { token });
            return true;
        }catch{
            return false;
        }
    }

    async #acquireSession(email: string, password: string): Promise<AuthResponse>{
        if(email === LOCAL_DEFAULTS.email){
            try{
                return await this.#api.request<AuthResponse>(authRoutes.localSignIn, {});
            }catch(err){
                if(!(err instanceof HttpError) || err.status !== 404) throw err;
            }
        }

        return this.#api.request<AuthResponse>(authRoutes.signIn, {
            body: {
                email,
                password
            }
        });
    }

    async #findOrCreateTeam(token: string, name: string): Promise<TeamResponse>{
        const teams = await this.#api.request<TeamResponse[]>(teamRoutes.listUserTeams, { token });
        const existing = teams[0];
        if(existing){
            this.props.log('stdout', `[bootstrap] reusing team ${existing._id}`);
            return existing;
        }
        this.props.log('stdout', '[bootstrap] creating team');
        return this.#createTeam(token, name);
    }

    // The account's cluster this stack can run: the first whose credentials it can read. A cluster
    // encrypted with secrets the stack no longer has stays with its data, and the stack gets a new
    // one beside it, under a name no other cluster of the team has.
    async #findOrCreateCluster(token: string, teamId: string, name: string, password: string): Promise<ClusterCredentials>{
        const clusters = await this.#api.request<PageOf<{ _id: string; name: string }>>(teamClusterRoutes.list, {
            params: { teamId },
            query: { limit: String(CLUSTER_SCAN_LIMIT) },
            token
        });
        for(const cluster of clusters.items){
            try{
                const daemonPassword = await this.#revealDaemonPassword(token, teamId, cluster._id, password);
                this.props.log('stdout', `[bootstrap] reusing cluster ${cluster._id}`);
                return { teamClusterId: cluster._id, daemonPassword };
            }catch(err){
                if(!(err instanceof HttpError) || err.code !== CLUSTER_CREDENTIALS_UNREADABLE){
                    throw err;
                }
                this.props.log('stderr', `[bootstrap] cluster ${cluster._id} was encrypted with a key this stack no longer has`);
            }
        }

        const taken = new Set(clusters.items.map((cluster) => cluster.name));
        let freeName = name;
        for(let suffix = 2; taken.has(freeName); suffix++){
            freeName = `${name} ${suffix}`;
        }
        return this.#createClusterWithCredentials(token, teamId, freeName, password);
    }

    async #createClusterWithCredentials(token: string, teamId: string, name: string, password: string): Promise<ClusterCredentials>{
        this.props.log('stdout', `[bootstrap] creating cluster ${name}`);
        const created = await this.#createCluster(token, teamId, name);
        const teamClusterId = created.teamCluster._id;
        return {
            teamClusterId,
            daemonPassword: await this.#revealDaemonPassword(token, teamId, teamClusterId, password)
        };
    }

    async #signUp(email: string, password: string, firstName: string, lastName: string): Promise<AuthResponse>{
        return this.#api.request<AuthResponse>(authRoutes.signUp, {
            body: {
                email,
                firstName: firstName || 'Local',
                lastName,
                password
            }
        });
    }

    async #createTeam(token: string, name: string): Promise<TeamResponse>{
        return this.#api.request<TeamResponse>(teamRoutes.create, {
            body: {
                name,
                description: ''
            },
            token
        });
    }

    async #setDefaultTeamForNewUsers(token: string, teamId: string): Promise<void>{
        await this.#api.request<unknown>(teamRoutes.setDefaultForNewUsers, {
            params: { teamId },
            body: { enabled: true },
            token
        });
    }

    async #createCluster(token: string, teamId: string, name: string): Promise<TeamClusterResponse>{
        return this.#api.request<TeamClusterResponse>(teamClusterRoutes.create, {
            params: { teamId },
            body: { name },
            token
        });
    }

    async #revealDaemonPassword(token: string, teamId: string, teamClusterId: string, password: string): Promise<string>{
        const data = await this.#api.request<{ services?: { daemon?: { password?: string } } }>(
            teamClusterRoutes.revealCredentials,
            {
                params: {
                    teamId,
                    teamClusterId
                },
                body: { password },
                token
            }
        );

        const daemonPassword = data.services?.daemon?.password;
        if(!daemonPassword) throw new Error('reveal-credentials returned no daemon password');
        return daemonPassword;
    }
};
