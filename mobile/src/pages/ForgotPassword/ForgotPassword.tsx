import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import API, { apiError } from '../../services/api';
import { colors } from '../../theme/colors';
import { styles } from '../../theme/styles';

export default function ForgotPassword() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    setError('');
    setMessage('');
    if (!email) {
      setError('Please enter your email');
      return;
    }
    try {
      setLoading(true);
      const res = await API.post<{ message: string }>('/auth/forgot-password', { email: email.trim() });
      setMessage(res.data.message);
    } catch (err) {
      setError(apiError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
      <View style={s.logoWrap}>
        <Text style={s.logo}>🌾</Text>
        <Text style={s.appTitle}>FarmAssist</Text>
        <Text style={s.appSub}>Reset Your Password</Text>
      </View>
      <Text style={s.welcome}>Forgot Password?</Text>
      <Text style={styles.subtitle}>Enter your registered email. We&apos;ll send you a temporary password.</Text>
      {error ? (
        <View style={[styles.errorBox, s.mt]}><Text style={styles.errorText}>{error}</Text></View>
      ) : null}
      {message ? (
        <View style={[styles.successBox, s.mt]}><Text style={styles.successText}>{message}</Text></View>
      ) : null}
      <Text style={[styles.label, s.mt]}>Email</Text>
      <TextInput
        style={styles.input}
        placeholder="Enter your email"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
      />
      <Pressable onPress={handleSubmit} disabled={loading} style={[styles.primaryButton, loading && styles.primaryButtonDisabled]}>
        <Text style={styles.primaryButtonText}>{loading ? 'Sending…' : 'Send Temporary Password'}</Text>
      </Pressable>
      <Pressable onPress={() => router.push('/(auth)/login')} style={s.signup}>
        <Text style={styles.mutedText}>Remember your password? <Text style={styles.linkText}>Login</Text></Text>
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
  signup: { alignItems: 'center', marginTop: 20 },
});
