// Keep the publication switch (draft vs. validation) independent of update support.
function hasUpdater(config) {
  const artifacts = Boolean(config.bundle.createUpdaterArtifacts);
  const endpoints = config.plugins?.updater?.endpoints ?? [];
  if (artifacts !== (endpoints.length > 0)) {
    throw new Error('Configure updater endpoints and createUpdaterArtifacts together');
  }
  return artifacts;
}

if (require.main === module) {
  console.log('UPDATER=' + hasUpdater(require('../../src-tauri/tauri.conf.json')));
}
module.exports = { hasUpdater };
