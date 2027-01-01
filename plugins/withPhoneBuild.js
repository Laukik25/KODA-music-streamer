const { withAppBuildGradle, withSettingsGradle, withMainApplication } = require('expo/config-plugins');

// Keep the normal Metro build available in the same development checkout.
// Only the phone build includes a bundle and omits the dev-client launcher.
function insert(config, marker, anchor, replacement) {
  const file = config.modResults;
  if (!file.contents.includes(marker)) {
    if (!file.contents.includes(anchor)) throw new Error('KODA could not find ' + anchor + ' in the Expo template');
    file.contents = file.contents.replace(anchor, replacement);
  }
  return config;
}

module.exports = function withPhoneBuild(config) {
  config = withSettingsGradle(config, mod => insert(mod, 'KODA_EMBEDDED', 'expoAutolinking.useExpoModules()', `if (System.getenv("KODA_EMBEDDED") == "1") {
  expoAutolinking.exclude = ["expo-dev-client", "expo-dev-launcher", "expo-dev-menu", "expo-dev-menu-interface"]
}
expoAutolinking.useExpoModules()`));

  config = withAppBuildGradle(config, mod => {
    insert(mod, 'def kodaEmbedded', 'react {', `def kodaEmbedded = System.getenv("KODA_EMBEDDED") == "1"
react {
    if (kodaEmbedded) {
        debuggableVariants = []
        extraPackagerArgs = ["--max-workers", "2"]
    }`);
    return insert(mod, '"KODA_EMBEDDED_BUILD"', 'defaultConfig {', `defaultConfig {
        buildConfigField "boolean", "KODA_EMBEDDED_BUILD", kodaEmbedded.toString()`);
  });

  return withMainApplication(config, mod => insert(mod, 'BuildConfig.KODA_EMBEDDED_BUILD',
    'context = applicationContext,',
    'context = applicationContext,\n      useDevSupport = BuildConfig.DEBUG && !BuildConfig.KODA_EMBEDDED_BUILD,'));
};
