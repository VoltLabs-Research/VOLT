import { pickLatestVoltRelease, VOLT_RELEASES_API } from '@volt/contracts/modules/system/releases';
import type { GitHubRelease } from '@/contracts/release';

const fetchLatestRelease = async (): Promise<GitHubRelease> => {
    const response = await fetch(VOLT_RELEASES_API, {
        headers: {
            Accept: 'application/vnd.github+json'
        }
    });

    if (!response.ok) {
        throw new Error('Failed to load the latest VOLT release');
    }

    // Picked by the same rule the desktop app and the server use, so the landing offers the release they update to.
    const latest = pickLatestVoltRelease(await response.json() as GitHubRelease[]);
    if (!latest) {
        throw new Error('No published VOLT release');
    }

    return latest;
};

let latestRelease: Promise<GitHubRelease> | null = null;

// The hero's download menu and the desktop card read the same release, so one request serves both.
// A failed request is dropped, and the next read asks again.
export const getLatestRelease = (): Promise<GitHubRelease> => {
    latestRelease ??= fetchLatestRelease().catch((error: unknown) => {
        latestRelease = null;
        throw error;
    });

    return latestRelease;
};
