// The release ID owns the existing library. Use a separate sandbox for development.
module.exports = ({ config }) => {
  if (process.env.KODA_VARIANT !== 'development') return config;

  return {
    ...config,
    name: config.name + ' Dev',
    plugins: [...(config.plugins ?? []), './plugins/withPhoneBuild'],
    android: { ...config.android, package: config.android.package + '.dev' },
  };
};
