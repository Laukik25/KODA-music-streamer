module.exports = ({ config }) => {
  const dev = process.env.KODA_VARIANT === 'development';
  return {
    ...config,
    name: config.name + (dev ? ' Dev' : ''),
    plugins: [...(config.plugins ?? []), './plugins/withKoda', ...(dev ? ['./plugins/withPhoneBuild'] : [])],
    android: { ...config.android, package: config.android.package + (dev ? '.dev' : '') },
  };
};
