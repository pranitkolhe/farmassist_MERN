import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import API, { apiError } from '../../services/api';
import { saveSession } from '../../utils/auth';
import { colors } from '../../theme/colors';
import { styles } from '../../theme/styles';

export default function ChangePassword() {
  const router = useRouter();
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleChange = async () => {
    if (!newPassword || !confirmPassword) {
      setError('All fields are required');
      return;
    }
    if (newPassword.length < 6) {
      setError('Password must be at least 6 characters');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }
    try {
      setLoading(true);
      const res = await API.post<{ token: string; user: { _id: string; name: string }; profileCompleted: boolean }>(
        '/auth/change-password',
        { newPassword },
      );
      await saveSession(res.data.token, res.data.user);
      router.replace(
        res.data.profileCompleted ? '/(tabs)/home' : { pathname: '/(tabs)/profile', params: { setup: '1' } },
      );
    } catch (err) {
      setError(apiError(err, 'Error updating password'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
      <View style={s.logoWrap}>
        <Text style={s.logo}>🌾</Text>
        <Text style={s.appTitle}>FarmAssist</Text>
        <Text style={s.appSub}>Change Password</Text>
      </View>
      <Text style={s.welcome}>Set a new password</Text>
      <Text style={styles.subtitle}>You logged in with a temporary password. Choose a new one to continue.</Text>
      {error ? (
        <View style={[styles.errorBox, s.mt]}><Text style={styles.errorText}>{error}</Text></View>
      ) : null}
      <Text style={[styles.label, s.mt]}>New Password</Text>
      <TextInput style={styles.input} placeholder="Minimum 6 characters" secureTextEntry value={newPassword} onChangeText={setNewPassword} autoComplete="new-password" />
      <Text style={[styles.label, s.mt]}>Confirm Password</Text>
      <TextInput style={styles.input} placeholder="Re-enter password" secureTextEntry value={confirmPassword} onChangeText={setConfirmPassword} autoComplete="new-password" />
      <Pressable onPress={handleChange} disabled={loading} style={[styles.primaryButton, loading && styles.primaryButtonDisabled]}>
        <Text style={styles.primaryButtonText}>{loading ? 'Updating…' : 'Update Password'}</Text>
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
});
