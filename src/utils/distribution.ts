import config from '../../src-tauri/tauri.conf.json';

export const PRODUCT_NAME = config.productName;
const REPOSITORY = 'solivansprvill-droid/ai-account-manager';
export const RELEASES_URL = 'https://github.com/' + REPOSITORY + '/releases';
const LATEST_RELEASE_API = 'https://api.github.com/repos/' + REPOSITORY + '/releases/latest';
export const UPDATER_ENABLED = Boolean(
  config.bundle.createUpdaterArtifacts && config.plugins.updater.endpoints.length &&
  config.plugins.updater.endpoints.every((url: string) => url.startsWith(RELEASES_URL + '/')),
);

// A locally compiled version isn't proof of publication on GitHub.
const publishedVersions = new Set(['1.6.2', '1.6.3', '1.6.4']);

export function hasPublishedRelease(version: string): boolean {
  return publishedVersions.has(version.trim());
}

export function scheduleUpdateChecks(
  enabled: boolean,
  check: (trigger: 'startup' | 'hourly') => Promise<void>,
) {
  if (!enabled) return;
  void check('startup');
  const id = setInterval(() => void check('hourly'), 60 * 60 * 1000);
  return () => clearInterval(id);
}

const STABLE_VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

// The changelog and locally installed Cockpit Tools are not release sources.
export function newerDistributionVersion(data: unknown, current = config.version): string | null {
  if (!data || typeof data !== 'object') return null;
  const release = data as Record<string, unknown>;
  const tag = release.tag_name;
  if (release.draft !== false || release.prerelease !== false || !release.published_at ||
      typeof tag !== 'string' || !tag.startsWith('v') || release.html_url !== RELEASES_URL + '/tag/' + tag) {
    return null;
  }
  const version = tag.slice(1);
  if (!STABLE_VERSION.test(version) || !STABLE_VERSION.test(current)) return null;
  const next = version.split('.').map(Number);
  const installed = current.split('.').map(Number);
  if (![...next, ...installed].every(Number.isSafeInteger)) return null;
  const different = next.findIndex((part, i) => part !== installed[i]);
  return different >= 0 && next[different] > installed[different] ? version : null;
}

export async function fetchDistributionVersion(signal: AbortSignal): Promise<string | null> {
  try {
    const response = await fetch(LATEST_RELEASE_API, {
      credentials: 'omit', redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer', signal,
    });
    return response.ok ? newerDistributionVersion(await response.json()) : null;
  } catch {
    // Offline, rate-limited or unverifiable releases never produce an update action.
    return null;
  }
}
