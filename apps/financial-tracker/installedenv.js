// Where an INSTALLED copy of the app looks for FORGE's shared\.env file.
// An installed app lives in a different folder from the repo, so it cannot find shared\.env by
// counting up folders. This is the one place that says where FORGE lives on this computer.
// To use another folder, set a Windows user variable FORGE_ENV_FILE to the full path of that .env file.
const FORGE_ENV_FILE = 'D:\\Projects\\Forge\\shared\\.env';

function installedEnvFile(env) {
  const e = env || process.env;
  const v = typeof e.FORGE_ENV_FILE === 'string' ? e.FORGE_ENV_FILE.trim() : '';
  return v || FORGE_ENV_FILE;
}

module.exports = { FORGE_ENV_FILE, installedEnvFile };