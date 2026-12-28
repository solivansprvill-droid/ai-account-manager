import assert from 'node:assert/strict';
import test from 'node:test';
import { deferred, loadHookModule, settlePromises } from './helpers/reactHookHarness';
import { scheduleUpdateChecks } from '../src/utils/distribution';

test('manual release checks never revive a stale button after network changes or unmount', async t => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const window = new EventTarget();
  let network = false;
  const first = deferred<string | null>();
  const signals: AbortSignal[] = [];
  const hook = loadHookModule(new URL('../src/hooks/useDistributionRelease.ts', import.meta.url), {
    '../services/mainWindowPreferences': { readMainWindowPreferences: async () => ({ external_network_enabled: network }) },
    '../utils/distribution': {
      scheduleUpdateChecks,
      fetchDistributionVersion: async (signal: AbortSignal) => {
        signals.push(signal);
        return signals.length === 1 ? first.promise : signals.length === 2 ? '2.0.0' : null;
      },
    },
  }, { window, AbortController });
  const sync = async (allowed: boolean) => {
    network = allowed;
    window.dispatchEvent(new Event('config-updated'));
    await settlePromises();
    return hook.flush();
  };
  assert.equal(hook.render(() => hook.exports.useDistributionRelease(true)), null);
  await settlePromises();
  assert.equal(signals.length, 0);
  assert.equal(await sync(true), null);
  assert.equal(await sync(false), null);
  assert.ok(signals[0].aborted);
  assert.equal(await sync(true), '2.0.0');
  first.resolve('1.9.0');
  await settlePromises();
  assert.equal(hook.flush(), '2.0.0');
  t.mock.timers.tick(3600000);
  await settlePromises();
  assert.equal(hook.flush(), null);
  hook.unmount();
  t.mock.timers.tick(3600000);
  assert.equal(signals.length, 3);
});

test('manual builds do not probe or invoke the upstream updater plugin', async () => {
  let probes = 0;
  const hook = loadHookModule(new URL('../src/hooks/useUpdaterRuntime.ts', import.meta.url), {
    '@tauri-apps/api/core': { invoke: async () => { probes++; } },
    '@tauri-apps/plugin-updater': { check: async () => { probes++; } },
  });
  const state = hook.render(() => hook.exports.useUpdaterRuntime(() => {}, false));
  assert.equal(await state.loadUpdateRuntimeInfo(), null);
  assert.equal(await state.runUpdaterCheck(), null);
  assert.equal(probes, 0);
  hook.unmount();
});
