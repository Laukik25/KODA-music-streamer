const { spawnSync } = require('node:child_process');
const result = spawnSync(process.execPath, [require.resolve('expo/bin/cli'), ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: { ...process.env, KODA_VARIANT: 'development' },
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
