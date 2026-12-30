import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.mystitchbooks.app',
  appName: 'MyStitchBook',
  webDir: 'capacitor-www',
  server: {
    // In production, the native shell points securely to our live Next.js web application via strict HTTPS
    url: process.env.CAPACITOR_SERVER_URL || 'https://app.mystitchbooks.com/login',
    cleartext: false, // Strict TLS enforcement (Blocks unencrypted HTTP)
    allowNavigation: [
      'app.mystitchbooks.com',
      'www.mystitchbooks.com',
      'mystitchbooks.com',
      '*.supabase.co',
    ],
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1500,
      backgroundColor: '#131220',
      showSpinner: false,
      androidSplashResourceName: 'splash',
      splashFullScreen: true,
      splashImmersive: true,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#131220',
    },
  },
  ios: {
    contentInset: 'always',
    preferredContentMode: 'mobile',
    scheme: 'MyStitchBook',
  },
  android: {
    allowMixedContent: false, // Security: Prevent non-HTTPS content inside webview
    captureInput: true,
    webContentsDebuggingEnabled: false, // Security: Disable remote webview inspection in production
  },
};

export default config;
