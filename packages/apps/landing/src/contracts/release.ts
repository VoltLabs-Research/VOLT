import type { GithubReleaseSummary } from '@volt/contracts/modules/system/releases';

// The release list rather than /releases/latest: the repository also publishes other products'
// releases, and GitHub's "latest" can be one of those, which has no installers.
export const GITHUB_RELEASES_PAGE = 'https://github.com/VoltLabs-Research/VOLT/releases';

export type DesktopOs = 'windows' | 'macos' | 'linux' | 'unknown';
export type CpuArch = 'arm' | 'x64' | 'unknown';

export interface GitHubReleaseAsset {
    name: string;
    browser_download_url: string;
    size: number;
};

export interface GitHubRelease extends GithubReleaseSummary {
    assets: GitHubReleaseAsset[];
};

// One row of the hero's download menu: an installer from the release, or the release page when it has none for that OS.
export interface DesktopInstaller {
    os: Exclude<DesktopOs, 'unknown'>;
    name: string;
    detail: string | null;
    href: string;
    size: number | null;
};
