import type { CpuArch, DesktopOs, GitHubRelease, GitHubReleaseAsset } from '@/contracts/release';
import { GITHUB_RELEASES_LATEST } from '@/contracts/release';

const INSTALLER_EXTENSIONS: Record<Exclude<DesktopOs, 'unknown'>, string[]> = {
    windows: ['.exe'],
    macos: ['.dmg'],
    linux: ['.appimage', '.deb']
};

// The release's installers for an OS, in the order of its extensions.
export const installerAssets = (assets: GitHubReleaseAsset[], os: Exclude<DesktopOs, 'unknown'>): GitHubReleaseAsset[] => (
    INSTALLER_EXTENSIONS[os].flatMap((extension) => (
        assets.filter((asset) => asset.name.toLowerCase().endsWith(extension))
    ))
);

const isArmAsset = (asset: GitHubReleaseAsset): boolean => {
    const name = asset.name.toLowerCase();
    return name.includes('arm64') || name.includes('aarch64');
};

// A Mac whose CPU the browser does not tell is more likely Apple Silicon.
const pickAsset = (assets: GitHubReleaseAsset[], os: Exclude<DesktopOs, 'unknown'>, arch: CpuArch): GitHubReleaseAsset | null => {
    const matches = installerAssets(assets, os);
    if (os !== 'macos') return matches[0] ?? null;

    const wantsArm = arch !== 'x64';
    return [...matches].sort((left, right) => (
        Number(isArmAsset(left) !== wantsArm) - Number(isArmAsset(right) !== wantsArm)
    ))[0] ?? null;
};

// Without the release, the link still opens the latest release page on GitHub.
export const resolveDesktopDownload = (
    release: GitHubRelease | null,
    os: DesktopOs,
    arch: CpuArch
): { href: string; version: string | null } => {
    const version = release?.tag_name.replace(/^v/i, '') ?? null;

    if (!release || os === 'unknown') {
        return {
            href: release?.html_url ?? GITHUB_RELEASES_LATEST,
            version
        };
    }

    return {
        href: pickAsset(release.assets, os, arch)?.browser_download_url ?? release.html_url,
        version
    };
};
