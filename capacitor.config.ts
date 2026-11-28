// Подготовка сборки Android (.apk / .aab) и iPhone (.ipa) через Capacitor.
// Перед сборкой выполните `npm run build` для обновления папки `dist`.

const config = {
  appId: 'ai.sota.assistant7',
  appName: 'Sota AI 7.0',
  webDir: 'dist',
  bundledWebRuntime: false,
  backgroundColor: '#080714',
  server: {
    androidScheme: 'https',
    iosScheme: 'capacitor',
  },
  android: {
    allowMixedContent: true,
    backgroundColor: '#080714',
  },
  ios: {
    backgroundColor: '#080714',
    contentInset: 'automatic',
    limitsNavigationsToAppBoundDomains: false,
  },
};

export default config;
