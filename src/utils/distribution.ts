import config from '../../src-tauri/tauri.conf.json';

export const PRODUCT_NAME = config.productName;
export const RELEASES_URL = 'https://github.com/solivansprvill-droid/ai-account-manager/releases';
export const UPDATER_ENABLED = Boolean(
  config.bundle.createUpdaterArtifacts && config.plugins.updater.endpoints.length,
);

// Keep the current tagged build in sync with Tauri. Changelogs also include
// upstream versions, so don't assume all older entries are our own releases.
const publishedVersions = new Set(['1.6.2', '1.6.3', config.version]);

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
