import AppConfig from '@/services/AppConfig';
import { fetchLatestRelease } from '@/services/Repository';
import { installRelease, resolveExtractedPath } from '@/services/SoftwareUpdater';
import { assertDevPaths } from '@/services/devPaths';
import { normalizeVersion } from '@volt/contracts/modules/system/releases';

interface SourceResolverProps{
    downloadDir: string;
    appConfig: AppConfig;
}

interface ResolvedSources{
    env: Record<string, string>;
    changed: boolean;

    commit: () => Promise<void>;
}

interface RepoUpdateStatus{
    repoId: string;
    installed: string | null;
    latest: string;
    changed: boolean;
}

const OWNER = 'voltlabs-research';
const REPO = 'volt';
const REPO_ID = `${OWNER}/${REPO}`;

export default class SourceResolver{
    constructor(private readonly props: SourceResolverProps){}

    async #devSources(): Promise<Record<string, string> | null>{
        const dev = await this.props.appConfig.getActiveDevMode();
        return dev ? { VOLT_SOURCE_DIR: dev.voltPath } : null;
    }

    async resolve(): Promise<ResolvedSources>{
        const dev = await this.#devSources();
        if(dev){
            assertDevPaths(dev.VOLT_SOURCE_DIR);
            return {
                env: dev,
                changed: true,
                commit: async () => {}
            };
        }

        const latest = await fetchLatestRelease(OWNER, REPO);
        const changed = latest.tag !== await this.props.appConfig.getInstalledReleaseTag(REPO_ID);
        return {
            env: {
                VOLT_SOURCE_DIR: changed
                    ? await installRelease(this.props.downloadDir, REPO_ID, latest)
                    : await resolveExtractedPath(this.props.downloadDir, REPO_ID),
                // The release the stack runs, which the server reports and compares against newer ones.
                VOLT_VERSION: normalizeVersion(latest.tag)
            },
            changed,
            commit: async () => {
                if(changed) await this.props.appConfig.updateRelease(REPO_ID, latest.tag);
            }
        };
    }

    async checkForUpdates(): Promise<{ devMode: boolean; repos: RepoUpdateStatus[] }>{
        if(await this.#devSources()) return {
            devMode: true,
            repos: []
        };

        const latest = await fetchLatestRelease(OWNER, REPO);
        const installed = await this.props.appConfig.getInstalledReleaseTag(REPO_ID);
        return {
            devMode: false,
            repos: [{
                repoId: REPO_ID,
                installed,
                latest: latest.tag,
                changed: latest.tag !== installed
            }]
        };
    }

    async resolveExisting(): Promise<Record<string, string>>{
        const dev = await this.#devSources();
        if(dev) return dev;

        const sources: Record<string, string> = {
            VOLT_SOURCE_DIR: await resolveExtractedPath(this.props.downloadDir, REPO_ID)
        };
        const installed = await this.props.appConfig.getInstalledReleaseTag(REPO_ID);
        if(installed) sources.VOLT_VERSION = normalizeVersion(installed);
        return sources;
    }
};
