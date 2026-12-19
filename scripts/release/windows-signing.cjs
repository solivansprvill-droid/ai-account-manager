const fs = require('node:fs');
const path = require('node:path');

// Authenticode and Tauri updater signatures are independent. A requested
// signature must never silently fall back to an unsigned artifact.
function windowsSigning(env) {
  const required = (env.WINDOWS_SIGNING_REQUIRED || 'false').trim().toLowerCase();
  if (!['true', 'false'].includes(required)) throw Error('Invalid WINDOWS_SIGNING_REQUIRED');
  const thumbprint = (env.WINDOWS_SIGNING_THUMBPRINT || '').replace(/\s/g, '').toUpperCase();
  if (!thumbprint && required === 'false') return null;
  if (!/^[A-F0-9]{40}$/.test(thumbprint)) throw Error('Expected WINDOWS_SIGNING_THUMBPRINT (40 hex digits)');
  return {
    certificateThumbprint: thumbprint,
    digestAlgorithm: 'sha256',
    timestampUrl: 'http://timestamp.digicert.com',
    tsp: true,
  };
}

function stagedCli(root, target) {
  const file = path.join(root, '.tmp', 'cockpit-cli', 'release', 'cockpit-cli-bundled-' + target + '.exe');
  if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile()) throw Error('Missing signed CLI staging input');
  return file;
}

module.exports = { windowsSigning, stagedCli };
