const fs = require('node:fs');
const path = require('node:path');
const {
  withAndroidManifest,
  withDangerousMod,
  withMainApplication,
  withAppBuildGradle,
} = require('expo/config-plugins');

function inject(source, marker, anchor, replacement) {
  if (source.includes(marker)) return source;
  if (!source.includes(anchor)) throw Error('KODA Android integration needs review at ' + anchor);
  return source.replace(anchor, replacement);
}

module.exports = function withKoda(config) {
  config = withAppBuildGradle(config, mod => {
    mod.modResults.contents = inject(
      mod.modResults.contents,
      '// KODA Media3',
      'dependencies {',
      'dependencies {\n    // KODA Media3\n    implementation("androidx.media3:media3-exoplayer:1.9.2")'
    );
    return mod;
  });
  config = withMainApplication(config, mod => {
    let src = inject(
      mod.modResults.contents,
      'koda.mobile.KodaPackage()',
      'PackageList(this).packages.apply {',
      'PackageList(this).packages.apply {\n          add(koda.mobile.KodaPackage())'
    );
    src = inject(
      src,
      'koda.mobile.KodaAudio.attach',
      'Application(), ReactApplication {',
      'Application(), ReactApplication, java.util.function.Consumer<Any?> {\n  override fun accept(value: Any?) { koda.mobile.KodaAudio.attach(this, value) }'
    );
    mod.modResults.contents = src;
    return mod;
  });
  config = withAndroidManifest(config, mod => {
    const m = mod.modResults.manifest;
    const app = m.application[0];
    const ns = 'android:';
    const component = (kind, name, attributes, action, resource) => {
      const list = (app[kind] ??= []);
      if (list.some(x => x.$['android:name'] === name)) return;
      list.push({
        $: { 'android:name': name, ...attributes },
        'intent-filter': [{ action: [{ $: { 'android:name': action } }] }],
        ...(resource && {
          'meta-data': [
            { $: { 'android:name': 'android.appwidget.provider', 'android:resource': resource } },
          ],
        }),
      });
    };
    component(
      'receiver',
      'koda.mobile.KodaWidget',
      { 'android:exported': 'false', 'android:label': 'KODA controls' },
      'android.appwidget.action.APPWIDGET_UPDATE',
      '@xml/koda_widget'
    );
    component(
      'service',
      'koda.mobile.KodaTile',
      {
        'android:exported': 'true',
        'android:label': 'KODA favourites',
        'android:icon': '@drawable/koda_play',
        'android:permission': 'android.permission.BIND_QUICK_SETTINGS_TILE',
      },
      'android.service.quicksettings.action.QS_TILE'
    );
    for (const permission of [
      'MODIFY_AUDIO_SETTINGS',
      'ACCESS_NETWORK_STATE',
      'USE_BIOMETRIC',
      'VIBRATE',
      'POST_NOTIFICATIONS',
    ]) {
      const name = 'android.permission.' + permission;
      const list = (m['uses-permission'] ??= []);
      if (!list.some(row => row.$[ns + 'name'] === name)) list.push({ $: { 'android:name': name } });
    }
    return mod;
  });
  return withDangerousMod(config, [
    'android',
    async mod => {
      const root = mod.modRequest.projectRoot;
      const main = path.join(mod.modRequest.platformProjectRoot, 'app/src/main');
      fs.cpSync(path.join(__dirname, 'koda'), main, { recursive: true });
      // RNTP 5.6 owns the player. Expose only its lifetime to this app. No reflection or global audio session.
      const file = path.join(
        root,
        'node_modules/@rntp/player/android/src/main/java/com/doublesymmetry/trackplayer/TrackPlayerPlaybackService.kt'
      );
      const before = fs.readFileSync(file, 'utf8');
      let next = before;
      for (const [anchor, value] of [
        ['exoPlayer = built', 'built'],
        ['exoPlayer?.release()', 'null'],
      ]) {
        const hook = '(application as? java.util.function.Consumer<Any?>)?.accept(' + value + ')';
        next = inject(
          next,
          hook,
          anchor,
          value === 'null' ? hook + '\n    ' + anchor : anchor + '\n    ' + hook
        );
      }
      if (next !== before) fs.writeFileSync(file, next);
      return mod;
    },
  ]);
};
