import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, initializeAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY || 'AIzaSyAuzdvTeMgr2XR0HTku_Bsuw1l6mPjcRsg',
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN || 'chess-6f6eb.firebaseapp.com',
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || 'chess-6f6eb',
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET || 'chess-6f6eb.firebasestorage.app',
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '642544329423',
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID || '1:642544329423:web:80c44e7a111f5610e6cdba',
  measurementId: process.env.EXPO_PUBLIC_FIREBASE_MEASUREMENT_ID || 'G-VX8PXN8DE3',
};

export const GOOGLE_WEB_CLIENT_ID =
  process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ||
  '642544329423-2vol959chcb02v69pbfvdie1bl8hh207.apps.googleusercontent.com';

export const GOOGLE_ANDROID_CLIENT_ID =
  process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID ||
  '642544329423-5qdrvc8r8ufiphrom4kjllhjhd79k705.apps.googleusercontent.com';

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

function createAuth() {
  try {
    // Firebase v11+/v12+ React Native persistence helper if exported
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const authModule = require('firebase/auth');
    if (typeof authModule.getReactNativePersistence === 'function') {
      return initializeAuth(app, {
        persistence: authModule.getReactNativePersistence(AsyncStorage),
      });
    }
  } catch {
    // Fall back to default auth instance if already initialized
  }
  return getAuth(app);
}

export const auth = createAuth();
export const db = getFirestore(app);
export default app;
