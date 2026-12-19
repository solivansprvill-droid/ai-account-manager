import config from '../../src-tauri/tauri.conf.json';

export const PRODUCT_NAME = config.productName;
export const RELEASES_URL = 'https://github.com/solivansprvill-droid/ai-account-manager/releases';
export const UPDATER_ENABLED = Boolean(
  config.bundle.createUpdaterArtifacts && config.plugins.updater.endpoints.length,
);

// The bundled changelog also contains releases from upstream.
const publishedVersions = new Set(['1.6.2']);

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
