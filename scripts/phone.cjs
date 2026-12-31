// One USB-connected device. Inspect the APK itself before any install.
const { execFileSync, spawnSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');

const devId = require('../app.json').expo.android.package + '.dev';
const apk = path.resolve('android/app/build/outputs/apk/debug/app-debug.apk');

function exec(program, ...args) {
  return execFileSync(program, args, { encoding: 'utf8', windowsHide: true }).trim();
}

function checkApk() {
  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
  if (!sdk) throw new Error('Set ANDROID_HOME to your Android SDK directory.');
  if (!fs.existsSync(apk)) throw new Error('No debug APK yet. See TESTING.md for build steps.');
  const dir = path.join(sdk, 'build-tools');
  const binaries = fs.readdirSync(dir).sort().reverse().map(v =>
    path.join(dir, v, process.platform === 'win32' ? 'aapt.exe' : 'aapt'));
  const aapt = binaries.find(binary => fs.existsSync(binary));
  if (!aapt) throw new Error('Install Android SDK Build Tools first.');
  const info = exec(aapt, 'dump', 'badging', apk);
  const id = info.match(/^package: name='([^']+)'/m)?.[1];
  if (id !== devId) throw new Error('Refusing unexpected APK. Expected ' + devId);
  console.log('Verified test package ' + id);
}

function run() {
  checkApk();
  if (process.argv.includes('--check')) return;
  const devices = exec('adb', 'devices').split(/\r?\n/).filter(line => /\t/.test(line));
  if (devices.length !== 1 || !devices[0].endsWith('\tdevice')) {
    throw new Error('Connect one phone, unlock it and approve USB debugging on your laptop.');
  }
  const installed = exec('adb', 'shell', 'pm', 'list', 'packages', devId);
  if (!installed.split(/\r?\n/).includes('package:' + devId)) {
    console.log('Installing KODA Dev beside your regular app...');
    console.log(exec('adb', 'install', '-t', apk));
  }
  console.log('Starting the USB development server. Leave this terminal open while testing.');
  const result = spawnSync(process.execPath, [
    require.resolve('expo/bin/cli'), 'start', '--dev-client', '--android', '--localhost',
    '--port', '8097', '--max-workers', '2',
  ], {
    stdio: 'inherit',
    env: { ...process.env, KODA_VARIANT: 'development', EXPO_OFFLINE: '1' },
  });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}

try {
  run();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
