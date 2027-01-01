// This is an installable ARM64 development build. Never replace the release app.
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');

const devId = require('../app.json').expo.android.package + '.dev';
const apk = path.resolve('android/app/build/outputs/apk/phone/KODA-Dev.apk');

function exec(program, ...args) {
  return execFileSync(program, args, { encoding: 'utf8', windowsHide: true, maxBuffer: 4 * 1024 * 1024 }).trim();
}

function checkApk() {
  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
  if (!sdk) throw new Error('Set ANDROID_HOME to your Android SDK directory.');
  if (!fs.existsSync(apk)) throw new Error('No standalone APK yet. Run npm run phone:build first.');
  const dir = path.join(sdk, 'build-tools');
  const binaries = fs.readdirSync(dir).sort().reverse().map(v =>
    path.join(dir, v, process.platform === 'win32' ? 'aapt.exe' : 'aapt'));
  const aapt = binaries.find(binary => fs.existsSync(binary));
  if (!aapt) throw new Error('Install Android SDK Build Tools first.');
  const info = exec(aapt, 'dump', 'badging', apk);
  const id = info.match(/^package: name='([^']+)'/m)?.[1];
  if (id !== devId) throw new Error('Refusing unexpected APK. Expected ' + devId);
  const activity = info.match(/^launchable-activity: name='([^']+)'/m)?.[1];
  if (activity !== devId + '.MainActivity') throw new Error('Unexpected launch activity.');
  const entries = exec(aapt, 'list', apk).split(/\r?\n/);
  if (!entries.includes('assets/index.android.bundle')) {
    throw new Error('This APK requires Metro. Run npm run phone:build to embed the app.');
  }
  const manifest = exec(aapt, 'dump', 'xmltree', apk, 'AndroidManifest.xml');
  if (/expo\.modules\.devlauncher/i.test(manifest) || !manifest.includes('TrackPlayerPlaybackService')) {
    throw new Error('Wrong launcher or missing playback service. Rebuild KODA Dev.');
  }
  if (!manifest.includes('koda.mobile.KodaWidget') || !manifest.includes('koda.mobile.KodaTile')) {
    throw new Error('This APK predates KODA widgets. Run npm run phone:build first.');
  }
  console.log('Verified standalone KODA Dev (' + devId + ')');
  return activity;
}

function run() {
  const activity = checkApk();
  if (process.argv.includes('--check')) return;
  const devices = exec('adb', 'devices').split(/\r?\n/).filter(line => /\t/.test(line));
  if (devices.length !== 1 || !devices[0].endsWith('\tdevice')) {
    if (!devices.length) throw new Error('No Android device found. Enable USB debugging or copy ' + apk + ' to the phone.');
    if (devices.length > 1) throw new Error('Disconnect extra devices and emulators, then retry.');
    if (devices[0].endsWith('unauthorized')) throw new Error('Unlock the phone and approve USB debugging for this laptop.');
    throw new Error('Device offline. Reconnect USB and check adb devices.');
  }

  // Always update the test package. An existing install may still be the old Metro client.
  console.log('Installing KODA Dev. Approve the update on your phone if asked.');
  const result = exec('adb', 'install', '-r', '-t', apk);
  if (!/^Success\s*$/m.test(result)) throw new Error(result || 'Android did not confirm installation.');
  const launch = exec('adb', 'shell', 'am', 'start', '-W', '-n', devId + '/' + activity);
  if (!/^Status: ok\s*$/m.test(launch)) throw new Error(launch || 'Could not start KODA Dev.');
  if (process.argv.includes('--watch')) return require('./watch-playback.cjs').watch();
  console.log('KODA Dev launched. You can unplug the phone. Start a track to test playback.');
}

try {
  run();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
