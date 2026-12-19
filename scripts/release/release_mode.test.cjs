const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const test = require('node:test');
const { hasUpdater } = require('./release_mode.cjs');
const { buildWindowsPortableArchive, createZip } = require('./build_windows_portable.cjs');
const config = require('../../src-tauri/tauri.conf.json');

test('release mode rejects incomplete updater configurations', () => {
  const mode = (createUpdaterArtifacts, endpoints) =>
    hasUpdater({ bundle: { createUpdaterArtifacts }, plugins: { updater: { endpoints } } });
  assert.equal(mode(false, []), false);
  assert.equal(mode(true, ['https://example.org/updates']), true);
  assert.throws(() => mode(true, []), /together/);
  assert.throws(() => mode(false, ['https://example.org/updates']), /together/);
});

test('manual release checks actual portable ZIP contents without updater signatures', t => {
  const releaseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'manual-release-'));
  t.after(() => fs.rmSync(releaseDir, { recursive: true, force: true }));
  const outputDir = path.join(releaseDir, 'assets');
  const version = config.version;
  for (const name of ['cockpit_tools.exe', 'cockpit-cli.exe']) {
    fs.writeFileSync(path.join(releaseDir, name), 'fixture');
  }
  const zip = buildWindowsPortableArchive({ releaseDir, outputDir, version });
  for (const suffix of ['x64-setup.exe', 'arm64-setup.exe', 'x64_zh-CN.msi']) {
    fs.writeFileSync(path.join(outputDir, 'AI.Account.Manager_' + version + '_' + suffix), 'fixture');
  }
  const verify = () => execFileSync(process.platform === 'win32' ? 'python' : 'python3',
    [path.join(__dirname, 'verify_installers.py'), outputDir], {
      encoding: 'utf8', stdio: 'pipe',
      env: { ...process.env, VERSION: version, RELEASE_LINUX: 'false', RELEASE_MACOS: 'false' },
    });
  assert.match(verify(), /Verified .* portable resources/);
  const prefix = path.basename(zip, '.zip') + '/';
  const entries = ['cockpit_tools.exe', 'cockpit-cli-bundled.exe'].map(name => ({
    archivePath: prefix + name, content: Buffer.from('fixture'),
  }));
  fs.writeFileSync(zip, createZip(entries));
  assert.throws(verify, /KeyError/);
});
