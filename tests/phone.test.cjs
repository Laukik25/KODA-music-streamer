const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const path = require('node:path');
const source = require('node:fs').readFileSync(require.resolve('../scripts/phone.cjs'), 'utf8');
const prod = require('../app.json').expo.android.package;
const dev = prod + '.dev';

function simulate({ apk = dev, devices = 'phone\tdevice', alreadyInstalled = false, checkOnly = false } = {}) {
  const calls = [];
  const process = { ...global.process, env: { ANDROID_HOME: 'sdk' }, argv: checkOnly ? ['--check'] : [], exitCode: 0 };
  const modules = {
    '../app.json': require('../app.json'),
    'node:path': path,
    'node:fs': { existsSync: () => true, readdirSync: () => ['36.0.0'] },
    'node:child_process': {
      execFileSync(command, args) {
        calls.push([command, ...args]);
        if (args[0] === 'dump') return "package: name='" + apk + "' versionCode='1'";
        if (args[0] === 'devices') return 'List of devices attached\n' + devices;
        if (args[0] === 'shell') return alreadyInstalled ? 'package:' + dev : '';
        if (args[0] === 'install') return 'Success';
        throw new Error('Unexpected device command');
      },
      spawnSync(command, args, options) {
        calls.push([options.env.KODA_VARIANT, ...args]);
        return { status: 0 };
      },
    },
  };
  const load = name => modules[name];
  load.resolve = name => name;
  vm.runInNewContext(source, { require: load, process, console: { log() {}, error() {} } });
  return { code: process.exitCode, calls };
}

test('launcher refuses the production APK before talking to any device', () => {
  const result = simulate({ apk: prod });
  assert.equal(result.code, 1);
  assert.equal(result.calls.length, 1);
});

test('launcher refuses unavailable, unauthorized, offline or multiple devices', () => {
  for (const devices of ['', 'a\tunauthorized', 'a\toffline', 'a\tdevice\nb\tdevice']) {
    const result = simulate({ devices });
    assert.equal(result.code, 1);
    assert.equal(result.calls.length, 2);
  }
});

test('launcher checks the actual package, installs only when missing and starts dev over USB', () => {
  for (const alreadyInstalled of [false, true]) {
    const { code, calls } = simulate({ alreadyInstalled });
    assert.equal(code, 0);
    assert.equal(calls[2].at(-1), dev);
    assert.equal(calls.filter(c => c[1] === 'install').length, alreadyInstalled ? 0 : 1);
    assert.equal(calls.at(-1)[0], 'development');
    assert.ok(calls.at(-1).includes('--localhost'));
    assert.ok(!calls.at(-1).includes('--offline'), 'Expo allows only one host mode');
    assert.ok(calls.at(-1).includes('--android'));
  }
});

test('verification mode never touches the phone', () => {
  const result = simulate({ checkOnly: true });
  assert.equal(result.code, 0);
  assert.equal(result.calls.length, 1);
});
