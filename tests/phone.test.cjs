const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const path = require('node:path');
const source = require('node:fs').readFileSync(require.resolve('../scripts/phone.cjs'), 'utf8');
const prod = require('../app.json').expo.android.package;
const dev = prod + '.dev';
const { playbackState } = require('../scripts/watch-playback.cjs');

function simulate({
  apk = dev, devices = 'phone\tdevice', entries = 'assets/index.android.bundle',
  manifest = 'TrackPlayerPlaybackService koda.mobile.KodaWidget koda.mobile.KodaTile', checkOnly = false, watch = false,
  install = 'Success', launch = 'Status: ok',
} = {}) {
  const calls = [];
  const process = {
    env: { ANDROID_HOME: 'sdk' },
    argv: checkOnly ? ['--check'] : watch ? ['--watch'] : [],
    exitCode: 0,
  };
  const modules = {
    '../app.json': require('../app.json'),
    'node:path': path,
    'node:fs': { existsSync: () => true, readdirSync: () => ['36.0.0'] },
    './watch-playback.cjs': { watch: () => calls.push(['watch']) },
    'node:child_process': {
      execFileSync(command, args) {
        calls.push([command, ...args]);
        if (args[1] === 'badging') {
          return "package: name='" + apk + "' versionCode='1'\nlaunchable-activity: name='" + apk + ".MainActivity'";
        }
        if (args[1] === 'xmltree') return manifest;
        if (args[0] === 'list') return entries;
        if (args[0] === 'devices') return 'List of devices attached\n' + devices;
        if (args[0] === 'install') return install;
        if (args[0] === 'shell' && args[1] === 'am') return launch;
        throw new Error('Unexpected device command');
      },
    },
  };
  vm.runInNewContext(source, { require: name => modules[name], process, console: { log() {}, error() {} } });
  return { code: process.exitCode, calls: calls.filter(call => ['adb', 'watch'].includes(call[0])) };
}

test('launcher refuses the production APK before talking to any device', () => {
  assert.deepEqual(simulate({ apk: prod }), { code: 1, calls: [] });
});

test('rejects an unbundled APK, the old dev launcher or a missing media service', () => {
  for (const properties of [
    { entries: 'assets/unrelated.file' },
    { manifest: 'TrackPlayerPlaybackService expo.modules.devlauncher.DevLauncherActivity' },
    { manifest: 'OtherService' },
    { manifest: 'TrackPlayerPlaybackService' },
    { manifest: 'TrackPlayerPlaybackService koda.mobile.KodaTile' },
  ]) assert.deepEqual(simulate(properties), { code: 1, calls: [] });
});

test('launcher refuses unavailable, unauthorized, offline or multiple devices', () => {
  for (const devices of ['', 'a\tunauthorized', 'a\toffline', 'a\tdevice\nb\tdevice']) {
    assert.deepEqual(simulate({ devices }), { code: 1, calls: [['adb', 'devices']] });
  }
});

test('updates the old client in place and opens only KODA Dev without a server or reverse tunnel', () => {
  const { code, calls } = simulate();
  assert.equal(code, 0);
  assert.equal(calls.length, 3);
  assert.deepEqual(calls[1].slice(0, 4), ['adb', 'install', '-r', '-t']);
  assert.ok(calls[1][4].endsWith('KODA-Dev.apk'));
  assert.deepEqual(calls[2], ['adb', 'shell', 'am', 'start', '-W', '-n', dev + '/' + dev + '.MainActivity']);
});

test('never launches after an install failure or tries to uninstall', () => {
  const { code, calls } = simulate({ install: 'Failure [INSTALL_FAILED_UPDATE_INCOMPATIBLE]' });
  assert.equal(code, 1);
  assert.equal(calls.length, 2);
  assert.equal(calls[1][1], 'install');
});

test('a failed launch does not start the watcher', () => {
  const { code, calls } = simulate({ launch: 'Error: Activity not found', watch: true });
  assert.equal(code, 1);
  assert.equal(calls.at(-1)[0], 'adb');
});

test('verification mode never touches the phone', () => {
  assert.deepEqual(simulate({ checkOnly: true }), { code: 0, calls: [] });
});

test('playback watcher runs only on request', () => {
  assert.deepEqual(simulate({ watch: true }).calls.at(-1), ['watch']);
});

test('parses numeric or named state transitions while ignoring other sessions', () => {
  const prefix = 'package=other.app\nstate=PlaybackState {state=PLAYING(3)}\r\n  package=' + dev + '\r\n  ';
  for (const [raw, label] of [['3', 'PLAYING'], ['PAUSED(2)', 'PAUSED'], ['3(PLAYING)', 'PLAYING'],
    ['STATE_BUFFERING', 'BUFFERING'], ['2', 'PAUSED']]) {
    assert.equal(playbackState(prefix + 'state=PlaybackState {state=' + raw + ', position=1200}'), label);
  }
  assert.equal(playbackState('package=' + prod + '\nstate=PlaybackState {state=3}'), 'WAITING FOR KODA DEV');
  assert.equal(playbackState(prefix + 'state=null'), 'NO STATE');
});

const buildSource = require('node:fs').readFileSync(require.resolve('../scripts/build-phone.cjs'), 'utf8');

function simulateBuild(before, after, calls) {
  let appId = before;
  const modules = {
    '../app.json': require('../app.json'),
    'node:path': path,
    'node:fs': {
      existsSync: () => appId !== undefined,
      readFileSync: () => 'applicationId "' + appId + '"',
      mkdirSync() {},
      copyFileSync: (_from, to) => calls.push(path.basename(to)),
    },
    'node:child_process': {
      spawnSync(program, args, { env }) {
        assert.equal(env.KODA_VARIANT, 'development');
        assert.equal(env.KODA_EMBEDDED, '1');
        assert.equal(env.EXPO_PUBLIC_KODA_PRACTICE, '0');
        assert.equal(env.NODE_ENV, 'production');
        if (args.includes('prebuild')) appId = after;
        calls.push([program, ...args].join(' '));
        return { status: 0 };
      },
    },
  };
  vm.runInNewContext(buildSource, {
    require: Object.assign(name => modules[name], { resolve: name => name }),
    __dirname, process: { argv: [], env: {}, platform: 'win32', execPath: 'node' },
  });
}

test('phone build refuses to prebuild over a production or unknown Android project', () => {
  for (const id of [prod, 'another.app', '']) {
    const calls = [];
    assert.throws(() => simulateBuild(id, dev, calls), /Refusing/);
    assert.deepEqual(calls, []);
  }
});

test('phone build stops before Gradle when prebuild selects the release ID', () => {
  const calls = [];
  assert.throws(() => simulateBuild(undefined, prod, calls), /Refusing/);
  assert.equal(calls.length, 1);
  assert.match(calls[0], /prebuild/);
});

test('fresh and repeat phone builds embed the test app and validate the resulting APK', () => {
  for (const id of [undefined, dev]) {
    const calls = [];
    simulateBuild(id, dev, calls);
    assert.match(calls[0], /prebuild/);
    assert.match(calls[1], /assembleDebug.*arm64-v8a/);
    assert.equal(calls[2], 'KODA-Dev.apk');
    assert.match(calls[3], /phone\.cjs --check/);
  }
});
