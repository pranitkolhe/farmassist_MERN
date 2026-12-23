import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import API, { apiError } from '../../services/api';
import { colors } from '../../theme/colors';
import { styles } from '../../theme/styles';

/**
 * Reset token arrives via deep link: farmassist://reset-password/<token>
 * (or /(auth)/reset-password?token=<token>). The website uses /reset-password/:token.
 */
export default function ResetPassword() {
  const router = useRouter();
  const { token } = useLocalSearchParams<{ token?: string }>();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const handleReset = async () => {
    setError('');
    setMessage('');
    if (!password || !confirmPassword) {
      setError('Please fill all fields');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }
    if (!token) {
      setError('Reset link is missing its token. Open the link from your email again.');
      return;
    }
    try {
      const res = await API.post<{ message: string }>(`/auth/reset-password/${token}`, { password });
      setMessage(res.data.message);
      setTimeout(() => router.push('/(auth)/login'), 2000);
    } catch (err) {
      setError(apiError(err, 'Reset failed'));
    }
  };

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
      <View style={s.logoWrap}>
        <Text style={s.logo}>🌾</Text>
        <Text style={s.appTitle}>FarmAssist</Text>
        <Text style={s.appSub}>Set New Password</Text>
      </View>
      <Text style={s.welcome}>Reset Password</Text>
      <Text style={styles.subtitle}>Enter your new password below</Text>
      {error ? (
        <View style={[styles.errorBox, s.mt]}><Text style={styles.errorText}>{error}</Text></View>
      ) : null}
      {message ? (
        <View style={[styles.successBox, s.mt]}><Text style={styles.successText}>{message}</Text></View>
      ) : null}
      <Text style={[styles.label, s.mt]}>New Password</Text>
      <View style={s.pwRow}>
        <TextInput style={[styles.input, s.pwInput]} placeholder="Enter new password" value={password} onChangeText={setPassword} secureTextEntry={!showPassword} autoComplete="new-password" />
        <Pressable onPress={() => setShowPassword(!showPassword)} style={s.eye}>
          <Text style={s.eyeText}>{showPassword ? '🙈' : '👁️'}</Text>
        </Pressable>
      </View>
      <Text style={[styles.label, s.mt]}>Confirm Password</Text>
      <TextInput style={styles.input} placeholder="Confirm password" value={confirmPassword} onChangeText={setConfirmPassword} secureTextEntry autoComplete="new-password" />
      <Pressable onPress={handleReset} style={styles.primaryButton}>
        <Text style={styles.primaryButtonText}>Reset Password</Text>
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
});
