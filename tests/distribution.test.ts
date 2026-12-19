import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { topRightAds, announcements } from '../announcements.json';
import { PRODUCT_NAME, RELEASES_URL, UPDATER_ENABLED, hasPublishedRelease, scheduleUpdateChecks } from '../src/utils/distribution';
import { resolveUpdaterDownloadUrl } from '../src/utils/updaterReleaseNotes';
import { isTopPromoAdVisibleOnPage } from '../src/utils/topPromoTargeting';

test('only published versions link to a tag of this distribution', () => {
  const current = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8')).version;
  assert.equal(hasPublishedRelease(current), true);
  assert.equal(resolveUpdaterDownloadUrl(current), RELEASES_URL + '/tag/v' + current);
  assert.equal(resolveUpdaterDownloadUrl(' 1.6.3 '), RELEASES_URL + '/tag/v1.6.3');
  assert.equal(resolveUpdaterDownloadUrl(' 1.6.2 '),
    'https://github.com/solivansprvill-droid/ai-account-manager/releases/tag/v1.6.2');
  for (const version of ['1.3.1', '', 'unknown']) {
    assert.equal(hasPublishedRelease(version), false);
    assert.equal(resolveUpdaterDownloadUrl(version), RELEASES_URL);
  }
});

test('manual builds schedule no updates, automatic builds clean up the hourly timer', t => {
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
