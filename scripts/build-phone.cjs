const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const android = path.join(root, 'android');
const gradle = path.join(android, 'app', 'build.gradle');
const expected = require('../app.json').expo.android.package + '.dev';
const env = {
  ...process.env, KODA_VARIANT: 'development', KODA_EMBEDDED: '1',
  EXPO_PUBLIC_KODA_PRACTICE: '1', NODE_ENV: 'production',
};

function checkProject() {
  if (fs.existsSync(gradle)) {
    const id = fs.readFileSync(gradle, 'utf8').match(/\bapplicationId\s+["']([^"']+)["']/)?.[1];
    if (id !== expected) throw new Error('Use a fresh checkout for KODA Dev. Refusing to modify another Android project.');
  }
}

function run(program, args, cwd, shell = false) {
  const result = spawnSync(program, args, { cwd, stdio: 'inherit', env, shell });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

checkProject();
run(process.execPath, [require.resolve('expo/bin/cli'), 'prebuild', '-p', 'android', '--no-install'], root);
checkProject();
const windows = process.platform === 'win32';
const args = [':app:assembleDebug', '--max-workers=2', '--no-daemon', '-PreactNativeArchitectures=arm64-v8a'];
if (process.argv.includes('--offline')) args.push('--offline');
run(windows ? 'gradlew.bat' : './gradlew', args, android, windows);
const output = path.join(android, 'app/build/outputs/apk');
fs.mkdirSync(path.join(output, 'phone'), { recursive: true });
fs.copyFileSync(path.join(output, 'debug/app-debug.apk'), path.join(output, 'phone/KODA-Dev.apk'));
run(process.execPath, ['scripts/phone.cjs', '--check'], root);
