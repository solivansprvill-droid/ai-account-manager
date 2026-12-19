const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { windowsSigning, stagedCli } = require('./windows-signing.cjs');
const { prepareCockpitCliBundle } = require('../cockpit-cli-bundle.cjs');
const { collectPortableFiles } = require('./build_windows_portable.cjs');

const thumb = 'abcde01234'.repeat(4);
const target = 'x86_64-pc-windows-msvc';

test('Authenticode is opt-in; incomplete signing configuration never downgrades to unsigned', () => {
  assert.equal(windowsSigning({}), null);
  assert.throws(() => windowsSigning({ WINDOWS_SIGNING_REQUIRED: 'true' }), /THUMBPRINT/);
  assert.throws(() => windowsSigning({ WINDOWS_SIGNING_REQUIRED: 'yes' }), /REQUIRED/);
  assert.throws(() => windowsSigning({ WINDOWS_SIGNING_THUMBPRINT: 'nonsense' }), /THUMBPRINT/);
  assert.deepEqual(windowsSigning({ WINDOWS_SIGNING_THUMBPRINT: ' ' + thumb }), {
    certificateThumbprint: thumb.toUpperCase(), digestAlgorithm: 'sha256',
    timestampUrl: 'http://timestamp.digicert.com', tsp: true,
  });
});

test('Windows installer and ZIP consume the same staged CLI and keep the Cargo binary unchanged', t => {
  const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'cli signing test '));
  t.after(() => fs.rmSync(repoRoot, { recursive: true, force: true }));
  const releaseDir = path.join(repoRoot, 'target', target, 'release');
  const cli = path.join(releaseDir, 'cockpit-cli.exe');
  fs.mkdirSync(releaseDir, { recursive: true });
  fs.writeFileSync(cli, 'raw');
  const env = { WINDOWS_SIGNING_THUMBPRINT: thumb };
  const output = prepareCockpitCliBundle({
    args: ['bundle', '--target', target], platform: 'win32', repoRoot, toolchainOptions: { env },
    run(command, args) {
      if (command === 'cargo') return;
      assert.equal(command, 'pwsh');
      assert.equal(args.at(-3), 'SignCli');
      assert.equal(args.at(-1), stagedCli(repoRoot, target));
      fs.writeFileSync(args.at(-1), 'signed fixture');
    },
  });
  const config = JSON.parse(fs.readFileSync(path.join(repoRoot, output.at(-1)), 'utf8'));
  assert.deepEqual(config.bundle.windows, windowsSigning(env));
  const sidecar = path.resolve(repoRoot, 'src-tauri', config.bundle.externalBin[0] + '-' + target + '.exe');
  assert.equal(sidecar, stagedCli(repoRoot, target));
  const files = collectPortableFiles({
    releaseDir, executablePath: path.join(releaseDir, 'cockpit-tools.exe'), cliPath: sidecar,
  });
  const zipCli = files.find(f => f.archivePath === 'cockpit-cli-bundled.exe');
  assert.equal(fs.readFileSync(zipCli.sourcePath, 'utf8'), 'signed fixture');
  assert.equal(fs.readFileSync(cli, 'utf8'), 'raw');
});

test('the release workflow checks signed packages after staging and before either upload', () => {
  const yaml = fs.readFileSync(path.resolve(__dirname, '../../.github/workflows/release.yml'), 'utf8');
  const job = yaml.slice(yaml.indexOf('  build-windows:'), yaml.indexOf('  build-macos-aarch64:'));
  const steps = ['-Action ImportCI', 'node scripts/tauri.cjs build', 'stage_release_assets.cjs',
    '-Action Verify', 'name: installer-windows-', 'Upload Windows release assets'];
  let previous = -1;
  for (const name of steps) {
    const current = job.indexOf(name);
    assert.ok(current > previous, 'Missing or out of order: ' + name);
    previous = current;
  }
  assert.equal((job.match(/secrets\.WINDOWS_PFX_PASSWORD/g) || []).length, 1);
});
