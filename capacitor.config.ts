import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.mystitchbooks.app',
  appName: 'MyStitchBook',
  webDir: 'capacitor-www',
  server: {
    // In production, the native shell opens /dashboard directly so logged-in users
    // cold-launch straight into the cached app offline (logged-out users redirect to /login).
    url: process.env.CAPACITOR_SERVER_URL || 'https://app.mystitchbooks.com/dashboard',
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
