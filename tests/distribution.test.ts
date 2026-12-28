import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { topRightAds, announcements } from '../announcements.json';
import { PRODUCT_NAME, RELEASES_URL, UPDATER_ENABLED, hasPublishedRelease, scheduleUpdateChecks, newerDistributionVersion, fetchDistributionVersion } from '../src/utils/distribution';
import { resolveUpdaterDownloadUrl } from '../src/utils/updaterReleaseNotes';
import { isTopPromoAdVisibleOnPage } from '../src/utils/topPromoTargeting';

test('only published versions link to a tag of this distribution', () => {
  assert.equal(hasPublishedRelease('1.6.4'), true);
  assert.equal(resolveUpdaterDownloadUrl('1.6.4'), RELEASES_URL + '/tag/v1.6.4');
  assert.equal(resolveUpdaterDownloadUrl('1.6.4', { url: 'https://example.org/upstream.exe' }), RELEASES_URL + '/tag/v1.6.4');
  assert.equal(resolveUpdaterDownloadUrl(' 1.6.3 '), RELEASES_URL + '/tag/v1.6.3');
  assert.equal(resolveUpdaterDownloadUrl(' 1.6.2 '),
    'https://github.com/solivansprvill-droid/ai-account-manager/releases/tag/v1.6.2');
  for (const version of ['1.3.1', '', 'unknown']) {
    assert.equal(hasPublishedRelease(version), false);
    assert.equal(resolveUpdaterDownloadUrl(version), RELEASES_URL);
  }
});

const stable = (version: string) => ({
  tag_name: 'v' + version, html_url: RELEASES_URL + '/tag/v' + version,
  draft: false, prerelease: false, published_at: '2026-12-20T10:00:00Z',
});

test('only a strictly newer stable release of this repository enables the update button', () => {
  assert.equal(newerDistributionVersion(stable('1.10.0'), '1.9.9'), '1.10.0');
  assert.equal(newerDistributionVersion(stable('1.7.2'), '1.7.1'), '1.7.2');
  for (const version of ['1.7.1', '1.6.4', '0.99.1', '2.0.0-rc.1', '1.7', '1.7.2/foo', '01.8.0', '']) {
    assert.equal(newerDistributionVersion(stable(version), '1.7.1'), null, version);
  }
  for (const invalid of [null, {}, { draft: true }, { prerelease: true }, { published_at: null },
    { html_url: 'https://github.com/jlcodes99/cockpit-tools/releases/tag/v2.0.0' },
    { html_url: RELEASES_URL + '/tag/v2.0.1' }, { tag_name: 'main' }]) {
    const data = invalid && Object.keys(invalid).length ? { ...stable('2.0.0'), ...invalid } : invalid;
    assert.equal(newerDistributionVersion(data, '1.7.1'), null, JSON.stringify(data));
  }
});

test('release request is anonymous, pinned, and fails closed on errors', async t => {
  const signal = new AbortController().signal;
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => Response.json(stable('9.0.0')));
  assert.equal(await fetchDistributionVersion(signal), '9.0.0');
  const [url, options] = fetchMock.mock.calls[0].arguments;
  assert.equal(url, 'https://api.github.com/repos/solivansprvill-droid/ai-account-manager/releases/latest');
  assert.equal(options?.redirect, 'error');
  assert.equal(options?.credentials, 'omit');
  for (const status of [403, 404, 429, 500]) {
    fetchMock.mock.mockImplementationOnce(async () => Response.json(stable('9.0.0'), { status }));
    assert.equal(await fetchDistributionVersion(signal), null);
  }
  fetchMock.mock.mockImplementationOnce(async () => { throw new Error('offline'); });
  assert.equal(await fetchDistributionVersion(signal), null);
});

test('disabled checks do nothing, enabled checks clean up the hourly timer', t => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const calls: string[] = [];
  const check = async (source: string) => { calls.push(source); };
  const config = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8'));
  assert.equal(UPDATER_ENABLED, Boolean(config.bundle.createUpdaterArtifacts && config.plugins.updater.endpoints.length));
  scheduleUpdateChecks(false, check);
  t.mock.timers.tick(3600000);
  assert.deepEqual(calls, []);
  const stop = scheduleUpdateChecks(true, check);
  t.mock.timers.tick(3600000);
  stop?.();
  t.mock.timers.tick(3600000);
  assert.deepEqual(calls, ['startup', 'hourly']);
});

test('both shops are embedded and limited to the dashboard and platform pages', () => {
  assert.deepEqual(topRightAds.map(ad => ad.ctaUrl), [
    'https://wzyp.cn/shop/86CA7TA7', 'https://www.16688.com.cn/shop/X8888',
  ]);
  for (const ad of topRightAds) {
    assert.ok(announcements.some(a => a.content.includes(ad.ctaUrl)));
    for (const page of ['dashboard', 'overview', 'codex', 'gemini-desktop', 'workbuddy_ai'] as const) {
      assert.equal(isTopPromoAdVisibleOnPage(ad, page), true, page);
    }
    for (const page of ['manual', '2fa', 'mcp-manager', 'skills-manager', 'proxy-management', 'api-relay', 'settings'] as const) {
      assert.equal(isTopPromoAdVisibleOnPage(ad, page), false, page);
    }
    assert.equal(isTopPromoAdVisibleOnPage({ ...ad, excludePlatforms: ['*'] }, 'dashboard'), true);
    assert.equal(isTopPromoAdVisibleOnPage({ ...ad, excludePlatforms: ['*'] }, 'codex'), false);
  }
});

test('stale local storage cannot supply startup promotions', async t => {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  t.after(() => {
    if (old) Object.defineProperty(globalThis, 'localStorage', old);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  });
  const getItem = t.mock.fn(() => JSON.stringify({ state: { ads: [{ id: 'old' }] }, savedAt: 1 }));
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem } });
  const { useTopRightAdStore } = await import('../src/stores/useTopRightAdStore');
  assert.equal(useTopRightAdStore.getState().initialized, false);
  assert.deepEqual(useTopRightAdStore.getState().state, { ad: null, ads: [] });
  assert.equal(getItem.mock.callCount(), 0);
});

test('locale files use the configured product name', () => {
  for (const file of readdirSync('src/locales').filter(name => name.endsWith('.json'))) {
    const data = JSON.parse(readFileSync('src/locales/' + file, 'utf8'));
    assert.equal(data.common.appName, PRODUCT_NAME, file);
    assert.equal(data.settings.about.appName, PRODUCT_NAME, file);
  }
});
