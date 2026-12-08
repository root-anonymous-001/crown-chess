import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import Constants from 'expo-constants';
import * as Google from 'expo-auth-session/providers/google';
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithCredential,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  updateProfile,
} from 'firebase/auth';
import { auth, GOOGLE_ANDROID_CLIENT_ID, GOOGLE_WEB_CLIENT_ID } from '../config/firebase';
import { UserProfile } from '../types/chess';
import { completeOnboarding, fetchLast30Matches, getOrCreateUserProfile } from '../services/firestoreService';

WebBrowser.maybeCompleteAuthSession();

function getNativeGoogleSignin() {
  try {
    // Only linked in custom EAS/native builds (safely returns null in Expo Go)
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const mod = require('@react-native-google-signin/google-signin');
    if (mod?.GoogleSignin && typeof mod.GoogleSignin.signIn === 'function') {
      return mod;
    }
  } catch {}
  return null;
}

interface AuthContextValue {
  userProfile: UserProfile | null;
  loading: boolean;
  authError: string | null;
  redirectUri: string;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string, username?: string, isSignUp?: boolean) => Promise<void>;
  signInAsGuest: (name?: string) => Promise<void>;
  finishOnboarding: (skillTierId: string) => Promise<UserProfile | null>;
  refreshProfile: (next: UserProfile) => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  userProfile: null,
  loading: true,
  authError: null,
  redirectUri: '',
  signInWithGoogle: async () => {},
  signInWithEmail: async () => {},
  signInAsGuest: async () => {},
  finishOnboarding: async () => null,
  refreshProfile: () => {},
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const isExpoGo = Constants.appOwnership === 'expo';
  const nativeGoogleRef = useRef<any>(getNativeGoogleSignin());

  useEffect(() => {
    const ng = nativeGoogleRef.current;
    if (ng?.GoogleSignin) {
      try {
        ng.GoogleSignin.configure({
          webClientId: GOOGLE_WEB_CLIENT_ID,
          offlineAccess: false,
        });
      } catch {}
    }
  }, []);

  const redirectUri = useMemo(() => {
    if (Platform.OS === 'android' && GOOGLE_ANDROID_CLIENT_ID && !isExpoGo) {
      const rev = `com.googleusercontent.apps.${GOOGLE_ANDROID_CLIENT_ID.split('.apps.googleusercontent.com')[0]}`;
      return `${rev}:/oauth2redirect`;
    }
    return undefined;
  }, [isExpoGo]);

  // Web/Expo-Go fallback via official Google provider (never injects illegal nonce on Code flow!)
  const [request, response, promptAsync] = Google.useAuthRequest({
    androidClientId: GOOGLE_ANDROID_CLIENT_ID,
    iosClientId: GOOGLE_WEB_CLIENT_ID,
    webClientId: GOOGLE_WEB_CLIENT_ID,
    scopes: ['openid', 'profile', 'email'],
    ...(redirectUri ? { redirectUri } : {}),
  });

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setUserProfile((prev) => (prev?.uid.startsWith('guest_') ? prev : null));
        setLoading(false);
        return;
      }
      try {
        const googleProviderPhoto =
          fbUser.photoURL ||
          fbUser.providerData?.find((p) => p?.photoURL)?.photoURL ||
          null;
        const profile = await getOrCreateUserProfile({
          uid: fbUser.uid,
          email: fbUser.email || '',
          displayName: fbUser.displayName || 'Chess Player',
          photoURL: googleProviderPhoto,
        });
        setUserProfile(profile);
        fetchLast30Matches(profile.uid).catch(() => {});
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Failed to load profile');
      } finally {
        setLoading(false);
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (response?.type === 'success') {
      const directIdToken = response.params?.id_token || response.authentication?.idToken;
      if (directIdToken) {
        setLoading(true);
        const cred = GoogleAuthProvider.credential(directIdToken);
        signInWithCredential(auth, cred).catch((err) => {
          setAuthError(err instanceof Error ? err.message : 'Firebase Google sign-in failed');
          setLoading(false);
        });
      } else {
        setAuthError(
          'Google sign-in completed without an ID token. Please retry or use Email Sign-In below.'
        );
      }
    } else if (response?.type === 'error') {
      const rawMsg = response.error?.message || 'Google sign-in failed';
      setAuthError(
        `${rawMsg} — Add your EAS keystore SHA-1 to Firebase Project Settings or use Email Sign-In below.`
      );
    }
  }, [response]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    const ng = nativeGoogleRef.current;

    // Preferred path in Android/iOS APK: Native Google Play Services Account Picker (zero Custom URI Error 400!)
    if (ng?.GoogleSignin && !isExpoGo) {
      setLoading(true);
      try {
        await ng.GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
        const res = await ng.GoogleSignin.signIn();
        if (res?.type === 'cancelled') {
          setLoading(false);
          return;
        }
        let idToken = res?.data?.idToken || null;
        if (!idToken) {
          const tokens = await ng.GoogleSignin.getTokens().catch(() => null);
          idToken = tokens?.idToken || null;
        }
        if (!idToken) {
          throw new Error('Google Sign-In did not return an ID token. Verify webClientId & SHA-1 in Firebase Console.');
        }
        const cred = GoogleAuthProvider.credential(idToken);
        const fbRes = await signInWithCredential(auth, cred);
        // Ensure Gmail profile picture is synced onto Firebase profile if empty
        const gPhoto = res?.data?.user?.photo;
        if (gPhoto && !fbRes.user.photoURL) {
          await updateProfile(fbRes.user, { photoURL: gPhoto }).catch(() => {});
        }
        return;
      } catch (err: any) {
        const msg = err?.message || 'Native Google Sign-In failed';
        if (String(err?.code) === '10' || /DEVELOPER_ERROR/i.test(msg)) {
          setAuthError(
            'DEVELOPER_ERROR: Add your EAS Android SHA-1 certificate in Firebase Console -> Project Settings -> Android App, then rebuild APK.'
          );
        } else {
          setAuthError(msg);
        }
        setLoading(false);
        return;
      }
    }

    if (Platform.OS === 'android' && isExpoGo) {
      setAuthError(
        'Expo Go me Google OAuth custom scheme restricted hota hai; standalone APK me Native Google Sign-In chalega. Testing ke liye Email ya Guest use karo!'
      );
      return;
    }

    if (!request) {
      setAuthError('Google OAuth is still initializing. Wait a second or use Email Sign-In below.');
      return;
    }
    await promptAsync();
  }, [isExpoGo, request, promptAsync]);

  const signInWithEmail = useCallback(
    async (email: string, password: string, username?: string, isSignUp = false) => {
      setAuthError(null);
      if (!email.trim() || password.length < 6) {
        setAuthError('Enter a valid email and a password of at least 6 characters.');
        return;
      }
      setLoading(true);
      try {
        if (isSignUp) {
          const res = await createUserWithEmailAndPassword(auth, email.trim(), password);
          if (username && username.trim()) {
            await updateProfile(res.user, { displayName: username.trim() });
          }
        } else {
          await signInWithEmailAndPassword(auth, email.trim(), password);
        }
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Authentication failed');
        setLoading(false);
      }
    },
    []
  );

  const signInAsGuest = useCallback(async (name = 'GrandPlayer') => {
    setAuthError(null);
    setLoading(true);
    try {
      const profile = await getOrCreateUserProfile({
        uid: 'guest_local_player',
        email: 'guest@crownchess.app',
        displayName: name,
        photoURL: null,
      });
      setUserProfile(profile);
    } finally {
      setLoading(false);
    }
  }, []);

  const finishOnboarding = useCallback(
    async (skillTierId: string): Promise<UserProfile | null> => {
      if (!userProfile) return null;
      const updated = await completeOnboarding(userProfile.uid, skillTierId);
      if (updated) setUserProfile(updated);
      return updated;
    },
    [userProfile]
  );

  const refreshProfile = useCallback((next: UserProfile) => {
    setUserProfile(next);
  }, []);

  const signOut = useCallback(async () => {
    setAuthError(null);
    const ng = nativeGoogleRef.current;
    if (ng?.GoogleSignin) {
      ng.GoogleSignin.signOut().catch(() => {});
    }
    if (userProfile && !userProfile.uid.startsWith('guest_')) {
      await firebaseSignOut(auth);
    }
    setUserProfile(null);
  }, [userProfile]);

  return (
    <AuthContext.Provider
      value={{
        userProfile,
        loading,
        authError,
        redirectUri: redirectUri || '',
        signInWithGoogle,
        signInWithEmail,
        signInAsGuest,
        finishOnboarding,
        refreshProfile,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
