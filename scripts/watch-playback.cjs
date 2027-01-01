// Read-only. The phone filters out track metadata. Print only KODA Dev state changes.
const { execFileSync } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const packageId = require('../app.json').expo.android.package + '.dev';

function playbackState(text) {
  const names = ['NONE', 'STOPPED', 'PAUSED', 'PLAYING', 'FAST_FORWARDING',
    'REWINDING', 'BUFFERING', 'ERROR', 'CONNECTING', 'SKIPPING_TO_PREVIOUS',
    'SKIPPING_TO_NEXT', 'SKIPPING_TO_QUEUE_ITEM'];
  let koda = false;
  for (const line of text.split(/\r?\n/)) {
    const field = line.trim();
    if (field.startsWith('package=')) koda = field.slice(8) === packageId;
    if (!koda || !field.startsWith('state=')) continue;
    const value = field.match(/^state=PlaybackState\s*\{\s*state=([A-Z_]+|\d+)\b/);
    if (!value) return 'NO STATE';
    const state = value[1].replace(/^STATE_/, '');
    return names[Number(state)] ?? (names.includes(state) ? state : 'UNKNOWN');
  }
  return 'WAITING FOR KODA DEV';
}

async function watch() {
  console.log('Start Test playback controls, lock the phone, then try the two-finger gesture twice.');
  console.log('Watching KODA Dev for up to 2 minutes. Ctrl+C stops this check.');
  let previous;
  const end = Date.now() + 120000;
  while (Date.now() < end) {
    let output;
    try {
      output = execFileSync('adb', ['shell',
        "dumpsys media_session | grep -E '^[[:space:]]*(package=|state=)' || true"],
        { encoding: 'utf8', timeout: 5000, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch {
      console.error('ADB could not read the session. Check USB debugging and the cable.');
      process.exitCode = 1;
      return;
    }
    const state = playbackState(output);
    if (state !== previous) {
      console.log(new Date().toLocaleTimeString(), state);
      previous = state;
    }
    await delay(1000);
  }
}

module.exports = { playbackState, watch };
if (require.main === module) void watch();
