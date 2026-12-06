import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

export function LoginScreen() {
  const { signInWithGoogle, signInWithEmail, signInAsGuest, loading, authError, redirectUri } = useAuth();
  const { palette } = useTheme();

  const [showEmailForm, setShowEmailForm] = useState(false);
  const [isSignUp, setIsSignUp] = useState(true);
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: palette.bg }]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <LinearGradient
            colors={palette.mode === 'dark' ? ['#0F291E', '#0E1410'] : ['#E7F2E2', '#F4F6F2']}
            style={styles.hero}
          >
            <Image
              source={require('../../assets/icon.png')}
              style={styles.logoImg}
              resizeMode="cover"
            />
            <Text style={[styles.brand, { color: palette.text }]}>CrownChess</Text>
            <Text style={[styles.tagline, { color: palette.textMuted }]}>
              100% Free Chess • 200–3000 Elo Bot • Offline Puzzles • Hinglish AI Coach • Royal 3D Board
            </Text>
          </LinearGradient>

          <View style={styles.actions}>
            {authError ? (
              <View style={[styles.errBox, { borderColor: palette.danger }]}>
                <Text style={{ color: palette.danger, fontSize: 12, fontWeight: '700' }}>{authError}</Text>
                <Text style={{ color: palette.textMuted, fontSize: 10.5, marginTop: 4 }}>
                  Redirect URI: {redirectUri}
                </Text>
              </View>
            ) : null}

            <Pressable
              onPress={signInWithGoogle}
              disabled={loading}
              style={[styles.googleBtn, { backgroundColor: palette.primary }]}
            >
              {loading ? (
                <ActivityIndicator color={palette.primaryText} />
              ) : (
                <>
                  <Ionicons name="logo-google" size={20} color={palette.primaryText} />
                  <Text style={[styles.googleText, { color: palette.primaryText }]}>
                    Continue with Google
                  </Text>
                </>
              )}
            </Pressable>

            <Pressable
              onPress={() => setShowEmailForm((v) => !v)}
              style={[styles.guestBtn, { backgroundColor: palette.card, borderColor: palette.accent }]}
            >
              <Ionicons name="mail-outline" size={18} color={palette.accent} />
              <Text style={[styles.guestText, { color: palette.text }]}>
                {showEmailForm ? 'Hide Email Sign-In' : 'Sign In / Create Account with Email'}
              </Text>
            </Pressable>

            {showEmailForm && (
              <View style={[styles.emailCard, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}>
                <View style={styles.modeSwitchRow}>
                  <Pressable
                    onPress={() => setIsSignUp(true)}
                    style={[
                      styles.modeTab,
                      { backgroundColor: isSignUp ? palette.primary : palette.bgElevated },
                    ]}
                  >
                    <Text style={{ color: isSignUp ? palette.primaryText : palette.textMuted, fontWeight: '800', fontSize: 12 }}>
                      Create Account
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setIsSignUp(false)}
                    style={[
                      styles.modeTab,
                      { backgroundColor: !isSignUp ? palette.primary : palette.bgElevated },
                    ]}
                  >
                    <Text style={{ color: !isSignUp ? palette.primaryText : palette.textMuted, fontWeight: '800', fontSize: 12 }}>
                      Sign In
                    </Text>
                  </Pressable>
                </View>

                {isSignUp && (
                  <TextInput
                    value={username}
                    onChangeText={setUsername}
                    placeholder="Username (e.g. DesiGM)"
                    placeholderTextColor={palette.textMuted}
                    style={[styles.input, { backgroundColor: palette.inputBg, color: palette.text, borderColor: palette.cardBorder }]}
                  />
                )}
                <TextInput
                  value={email}
                  onChangeText={setEmail}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  placeholder="Email address"
                  placeholderTextColor={palette.textMuted}
                  style={[styles.input, { backgroundColor: palette.inputBg, color: palette.text, borderColor: palette.cardBorder }]}
                />
                <TextInput
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                  placeholder="Password (min 6 chars)"
                  placeholderTextColor={palette.textMuted}
                  style={[styles.input, { backgroundColor: palette.inputBg, color: palette.text, borderColor: palette.cardBorder }]}
                />
                <Pressable
                  onPress={() => signInWithEmail(email, password, username, isSignUp)}
                  disabled={loading}
                  style={[styles.emailSubmitBtn, { backgroundColor: palette.accent }]}
                >
                  <Text style={{ color: '#06131D', fontWeight: '900', fontSize: 14 }}>
                    {isSignUp ? 'Register & Play' : 'Login with Email'}
                  </Text>
                </Pressable>
              </View>
            )}

            <Pressable
              onPress={() => signInAsGuest('GrandPlayer')}
              disabled={loading}
              style={[styles.guestBtn, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}
            >
              <Ionicons name="flash-outline" size={18} color={palette.text} />
              <Text style={[styles.guestText, { color: palette.text }]}>
                Quick Play as Guest
              </Text>
            </Pressable>

            <Text style={[styles.note, { color: palette.textMuted }]}>
              Free forever for all players—supported by non-intrusive ads.
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { flexGrow: 1, justifyContent: 'space-between', padding: 20 },
  hero: {
    borderRadius: 28,
    padding: 24,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 18,
  },
  logoImg: {
    width: 112,
    height: 112,
    borderRadius: 26,
    marginBottom: 14,
  },
  brand: { fontSize: 32, fontWeight: '900', letterSpacing: 0.4 },
  tagline: {
    fontSize: 13.5,
    textAlign: 'center',
    lineHeight: 20,
    marginTop: 8,
    maxWidth: 310,
  },
  actions: { gap: 11, paddingBottom: 12 },
  errBox: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    backgroundColor: 'rgba(239, 68, 68, 0.08)',
  },
  googleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 15,
    borderRadius: 16,
  },
  googleText: { fontSize: 16, fontWeight: '900' },
  guestBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: 16,
    borderWidth: 1,
  },
  guestText: { fontSize: 14, fontWeight: '700' },
  emailCard: {
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    gap: 10,
  },
  modeSwitchRow: { flexDirection: 'row', gap: 8 },
  modeTab: { flex: 1, paddingVertical: 8, borderRadius: 10, alignItems: 'center' },
  input: {
    borderWidth: 1,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13.5,
  },
  emailSubmitBtn: {
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: 'center',
  },
  note: { fontSize: 11.5, textAlign: 'center', marginTop: 4 },
});
