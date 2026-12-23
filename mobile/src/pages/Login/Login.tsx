import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import API, { apiError } from '../../services/api';
import { routeForRedirect, saveSession } from '../../utils/auth';
import { colors } from '../../theme/colors';
import { styles } from '../../theme/styles';

interface LoginResponse {
  token: string;
  user: { _id: string; name: string };
  redirect?: string;
  message?: string;
}

export default function Login() {
  const router = useRouter();
  const { expired } = useLocalSearchParams<{ expired?: string }>();
  const [mobileNumber, setMobileNumber] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogin = async () => {
    setError('');
    if (!mobileNumber || !password) {
      setError('Please enter both mobile number and password');
      return;
    }
    if (!/^\d{10}$/.test(mobileNumber)) {
      setError('Please enter a valid 10-digit mobile number');
      return;
    }
    try {
      setLoading(true);
      const res = await API.post<LoginResponse>('/auth/login', { phone: mobileNumber, password });
      await saveSession(res.data.token, res.data.user);
      router.replace(routeForRedirect(res.data.redirect) as never);
    } catch (err) {
      setError(apiError(err, 'Login failed'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
      <View style={s.logoWrap}>
        <Text style={s.logo}>🌾</Text>
        <Text style={s.appTitle}>FarmAssist</Text>
        <Text style={s.appSub}>Your Smart Farming Partner</Text>
      </View>
      <Text style={s.welcome}>Welcome Back!</Text>
      <Text style={styles.subtitle}>Login to manage your farm</Text>
      {expired === '1' && !error ? (
        <View style={styles.infoBox}><Text style={styles.infoText}>Your session expired. Please login again.</Text></View>
      ) : null}
      {error ? (
        <View style={styles.errorBox}><Text style={styles.errorText}>{error}</Text></View>
      ) : null}
      <Text style={[styles.label, s.mt]}>Mobile Number</Text>
      <TextInput
        style={styles.input}
        placeholder="Enter your mobile number"
        value={mobileNumber}
        onChangeText={(v) => setMobileNumber(v.replace(/\D/g, '').slice(0, 10))}
        keyboardType="phone-pad"
        maxLength={10}
        autoComplete="tel"
      />
      <Text style={[styles.label, s.mt]}>Password</Text>
      <View style={s.pwRow}>
        <TextInput
          style={[styles.input, s.pwInput]}
          placeholder="Enter your password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry={!showPassword}
          autoComplete="current-password"
        />
        <Pressable onPress={() => setShowPassword(!showPassword)} style={s.eye}>
          <Text style={s.eyeText}>{showPassword ? '🙈' : '👁️'}</Text>
        </Pressable>
      </View>
      <Pressable onPress={() => router.push('/(auth)/forgot-password')} style={s.forgot}>
        <Text style={styles.linkText}>Forgot Password?</Text>
      </Pressable>
      <Pressable onPress={handleLogin} disabled={loading} style={[styles.primaryButton, loading && styles.primaryButtonDisabled]}>
        <Text style={styles.primaryButtonText}>{loading ? 'Logging in…' : 'Login'}</Text>
      </Pressable>
      <Pressable onPress={() => router.push('/(auth)/signup')} style={s.signup}>
        <Text style={styles.mutedText}>
          Don&apos;t have an account? <Text style={styles.linkText}>Sign Up</Text>
        </Text>
      </Pressable>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  logoWrap: { alignItems: 'center', marginTop: 32, marginBottom: 24 },
  logo: { fontSize: 56 },
  appTitle: { fontSize: 28, fontWeight: '800', color: colors.greenDeep, marginTop: 8 },
  appSub: { color: colors.muted, marginTop: 2 },
  welcome: { fontSize: 22, fontWeight: '800', color: colors.ink },
  mt: { marginTop: 16 },
  pwRow: { flexDirection: 'row', alignItems: 'center' },
  pwInput: { flex: 1 },
  eye: { position: 'absolute', right: 12, padding: 6 },
  eyeText: { fontSize: 18 },
  forgot: { alignSelf: 'flex-end', marginTop: 10 },
  signup: { alignItems: 'center', marginTop: 20 },
});
