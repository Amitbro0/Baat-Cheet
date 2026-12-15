import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.amitbro0.baatcheet',
  appName: 'Calculator',
  webDir: 'dist',
  server: {
    url: 'https://baat-cheet.proedithouse.workers.dev',
    cleartext: false,
  },
  android: {
    allowMixedContent: false,
  },
};

export default config;
