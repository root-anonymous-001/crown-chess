import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import Constants from 'expo-constants';
import {
  exchangeCodeAsync,
  makeRedirectUri,
  ResponseType,
  useAuthRequest,
  useAutoDiscovery,
} from 'expo-auth-session';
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
import { completeOnboarding, getOrCreateUserProfile } from '../services/firestoreService';

WebBrowser.maybeCompleteAuthSession();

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
  const hasNativeAndroidClient = Platform.OS === 'android' && Boolean(GOOGLE_ANDROID_CLIENT_ID) && !isExpoGo;
  const activeClientId = hasNativeAndroidClient ? GOOGLE_ANDROID_CLIENT_ID : GOOGLE_WEB_CLIENT_ID;
  const androidReversedScheme = hasNativeAndroidClient
    ? `com.googleusercontent.apps.${GOOGLE_ANDROID_CLIENT_ID.split('.apps.googleusercontent.com')[0]}`
    : 'crownchess';

  const redirectUri = useMemo(
    () =>
      hasNativeAndroidClient
        ? `${androidReversedScheme}:/oauth2redirect`
        : makeRedirectUri({
            scheme: 'crownchess',
          }),
    [androidReversedScheme, hasNativeAndroidClient]
  );

  const discovery = useAutoDiscovery('https://accounts.google.com');
  const stableNonce = useRef(`nonce_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`).current;

  const authRequestConfig = useMemo(
    () => ({
      clientId: activeClientId,
      scopes: ['openid', 'profile', 'email'],
      redirectUri,
      responseType: hasNativeAndroidClient ? ResponseType.Code : ResponseType.IdToken,
      usePKCE: hasNativeAndroidClient,
      extraParams: {
        nonce: stableNonce,
      },
    }),
    [activeClientId, redirectUri, hasNativeAndroidClient, stableNonce]
  );

  const [request, response, promptAsync] = useAuthRequest(authRequestConfig, discovery);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setUserProfile((prev) => (prev?.uid.startsWith('guest_') ? prev : null));
        setLoading(false);
        return;
      }
      try {
        const profile = await getOrCreateUserProfile({
          uid: fbUser.uid,
          email: fbUser.email || '',
          displayName: fbUser.displayName || 'Chess Player',
          photoURL: fbUser.photoURL,
        });
        setUserProfile(profile);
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
      } else if (response.params?.code && discovery) {
        setLoading(true);
        exchangeCodeAsync(
          {
            clientId: activeClientId,
            code: response.params.code,
            redirectUri,
            extraParams: request?.codeVerifier ? { code_verifier: request.codeVerifier } : undefined,
          },
          discovery
        )
          .then((tokenRes) => {
            if (!tokenRes.idToken) {
              throw new Error('Google code exchange succeeded without an ID token.');
            }
            const cred = GoogleAuthProvider.credential(tokenRes.idToken);
            return signInWithCredential(auth, cred);
          })
          .catch((err) => {
            setAuthError(err instanceof Error ? err.message : 'Google token exchange failed');
            setLoading(false);
          });
      } else {
        setAuthError(
          'Google returned an authorization code without an ID token. Use Email Sign-In below.'
        );
      }
    } else if (response?.type === 'error') {
      const rawMsg = response.error?.message || 'Google sign-in failed';
      setAuthError(
        `${rawMsg} — Verify EAS SHA-1 matches Firebase + Google Cloud Console, or use Email Sign-In below.`
      );
    }
  }, [response, discovery, activeClientId, redirectUri, request?.codeVerifier]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    if (Platform.OS === 'android' && !hasNativeAndroidClient) {
      setAuthError(
        isExpoGo
          ? 'Google Sign-In standalone Android APK me kaam karta hai (Expo Go custom scheme ko Google block karta hai). Testing ke liye neeche Email Sign-In ya Guest mode use karo!'
          : 'Android OAuth Client ID missing. Email Sign-In use karo.'
      );
      return;
    }
    if (!request || !discovery) {
      setAuthError('Google OAuth is still initializing. Wait a second or use Email Sign-In below.');
      return;
    }
    await promptAsync();
  }, [hasNativeAndroidClient, isExpoGo, request, discovery, promptAsync]);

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
        redirectUri,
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
