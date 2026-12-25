/** Gives the unpacked app its updater and the fingerprint of every file. After icons and signing, which change the files. */
const { execFileSync } = require('node:child_process');
const { join } = require('node:path');

exports.default = ({ appOutDir, packager }) => {
  const root = packager.projectDir;
  execFileSync(process.execPath, [join(root, 'vendor/updater/pack.mjs'), 'state', '--config', join(root, 'update.config.json'), '--version', packager.appInfo.version, '--folder', appOutDir], { stdio: 'inherit' });
};
