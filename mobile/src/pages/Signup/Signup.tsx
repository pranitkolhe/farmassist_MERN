import { useEffect, useState } from 'react';
import { FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import API, { apiError } from '../../services/api';
import { routeForRedirect, saveSession } from '../../utils/auth';
import { INDIAN_STATES } from '../../utils/constants';
import { colors } from '../../theme/colors';
import { styles } from '../../theme/styles';

type Field = 'fullName' | 'email' | 'mobileNumber' | 'state' | 'district' | 'password' | 'confirmPassword';

interface SendOtpResponse { message: string; userId: string; devOtp?: string }
interface SignupResponse { token: string; user: { _id: string; name: string }; redirect?: string }

const EMPTY: Record<Field, string> = { fullName: '', email: '', mobileNumber: '', state: '', district: '', password: '', confirmPassword: '' };

export default function SignUp() {
  const router = useRouter();
  const [values, setValues] = useState<Record<Field, string>>(EMPTY);
  const [touched, setTouched] = useState<Partial<Record<Field, boolean>>>({});
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [otp, setOtp] = useState('');
  const [userId, setUserId] = useState('');
  const [devOtp, setDevOtp] = useState('');
  const [isOtpSent, setIsOtpSent] = useState(false);
  const [isOtpVerified, setIsOtpVerified] = useState(false);
  const [busy, setBusy] = useState<'' | 'send' | 'verify' | 'submit'>('');
  const [resendIn, setResendIn] = useState(0);
  const [statePickerOpen, setStatePickerOpen] = useState(false);
  const [message, setMessage] = useState<{ type: 'error' | 'success' | 'info'; text: string } | null>(null);

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  const validate = (field: Field, v: Record<Field, string> = values): string => {
    const value = v[field].trim();
    switch (field) {
      case 'fullName':
        if (!value) return 'Please enter your name';
        return value.length < 3 ? 'Name must be at least 3 characters' : '';
      case 'email':
        if (!value) return 'Email is needed for password recovery';
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? '' : 'Enter a valid email address';
      case 'mobileNumber':
        return /^\d{10}$/.test(value) ? '' : 'Enter a valid 10-digit mobile number';
      case 'state':
        return value ? '' : 'Please select your state';
      case 'district':
        return value ? '' : 'Please enter your district';
      case 'password':
        return v.password.length >= 6 ? '' : 'Password must be at least 6 characters';
      case 'confirmPassword':
        if (!v.confirmPassword) return 'Please confirm your password';
        return v.confirmPassword === v.password ? '' : 'Passwords do not match';
      default:
        return '';
    }
  };

  const setField = (field: Field, value: string) => setValues((prev) => ({ ...prev, [field]: value }));
  const touch = (field: Field) => setTouched((prev) => ({ ...prev, [field]: true }));
  const errorFor = (field: Field) => (touched[field] ? validate(field) : '');

  const handleSendOtp = async () => {
    touch('mobileNumber');
    if (validate('mobileNumber')) return;
    try {
      setBusy('send');
      setMessage(null);
      const res = await API.post<SendOtpResponse>('/auth/send-otp', { phone: values.mobileNumber });
      setUserId(res.data.userId);
      setDevOtp(res.data.devOtp || '');
      setIsOtpSent(true);
      setResendIn(30);
      setMessage({ type: 'success', text: `OTP sent to +91 ${values.mobileNumber}` });
    } catch (err) {
      setMessage({ type: 'error', text: apiError(err, 'Failed to send OTP') });
    } finally {
      setBusy('');
    }
  };

  const handleVerifyOtp = async () => {
    if (!/^\d{4,6}$/.test(otp)) {
      setMessage({ type: 'error', text: 'Enter the OTP you received' });
      return;
    }
    try {
      setBusy('verify');
      await API.post('/auth/verify-otp', { userId, otp });
      setIsOtpVerified(true);
      setDevOtp('');
      setMessage({ type: 'success', text: 'Mobile number verified. Complete the remaining details.' });
    } catch (err) {
      setMessage({ type: 'error', text: apiError(err, 'Invalid OTP') });
    } finally {
      setBusy('');
    }
  };

  const handleSignUp = async () => {
    const fields: Field[] = ['fullName', 'email', 'mobileNumber', 'state', 'district', 'password', 'confirmPassword'];
    setTouched(Object.fromEntries(fields.map((f) => [f, true])));
    const firstError = fields.map((f) => validate(f)).find(Boolean);
    if (firstError) {
      setMessage({ type: 'error', text: firstError });
      return;
    }
    if (!isOtpVerified) {
      setMessage({ type: 'error', text: 'Please verify your mobile number first' });
      return;
    }
    try {
      setBusy('submit');
      const res = await API.post<SignupResponse>('/auth/signup', {
        name: values.fullName.trim(),
        phone: values.mobileNumber,
        email: values.email.trim(),
        state: values.state,
        district: values.district.trim(),
        password: values.password,
      });
      await saveSession(res.data.token, res.data.user);
      router.replace(routeForRedirect(res.data.redirect) as never);
    } catch (err) {
      setMessage({ type: 'error', text: apiError(err, 'Signup failed') });
    } finally {
      setBusy('');
    }
  };

  const field = (f: Field, label: string, input: React.ReactNode) => (
    <View style={s.field}>
      <Text style={styles.label}>{label} *</Text>
      {input}
      {errorFor(f) ? <Text style={styles.fieldError}>{errorFor(f)}</Text> : null}
    </View>
  );

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
      <View style={s.logoWrap}>
        <Text style={s.logo}>🌾</Text>
        <Text style={s.appTitle}>Create Account</Text>
        <Text style={s.appSub}>Join FarmAssist in 2 minutes</Text>
      </View>
      {message ? (
        <View style={message.type === 'error' ? styles.errorBox : message.type === 'success' ? styles.successBox : styles.infoBox}>
          <Text style={message.type === 'error' ? styles.errorText : message.type === 'success' ? styles.successText : styles.infoText}>{message.text}</Text>
        </View>
      ) : null}
      {field('fullName', 'Full Name', (
        <TextInput style={[styles.input, errorFor('fullName') && styles.inputError]} placeholder="Enter your full name" value={values.fullName} onChangeText={(v) => setField('fullName', v)} onBlur={() => touch('fullName')} autoComplete="name" />
      ))}
      {field('email', 'Email', (
        <TextInput style={[styles.input, errorFor('email') && styles.inputError]} placeholder="you@example.com" value={values.email} onChangeText={(v) => setField('email', v)} onBlur={() => touch('email')} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
      ))}
      {field('mobileNumber', 'Mobile Number', (
        <TextInput style={[styles.input, errorFor('mobileNumber') && styles.inputError]} placeholder="10 digit mobile number" value={values.mobileNumber} onChangeText={(v) => setField('mobileNumber', v.replace(/\D/g, '').slice(0, 10))} onBlur={() => touch('mobileNumber')} keyboardType="phone-pad" maxLength={10} editable={!isOtpVerified} />
      ))}
      {!isOtpVerified ? (
        <View>
          {isOtpSent ? (
            <View style={s.field}>
              <Text style={styles.label}>Enter OTP *</Text>
              <TextInput style={styles.input} placeholder="6-digit OTP" value={otp} onChangeText={(v) => setOtp(v.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" maxLength={6} autoComplete="sms-otp" />
              {devOtp ? <Text style={s.devOtp}>Development mode — your OTP is {devOtp}</Text> : null}
              <Pressable onPress={handleVerifyOtp} disabled={busy === 'verify'} style={[styles.secondaryButton, busy === 'verify' && styles.primaryButtonDisabled]}>
                <Text style={styles.secondaryButtonText}>{busy === 'verify' ? 'Verifying…' : 'Verify OTP'}</Text>
              </Pressable>
            </View>
          ) : null}
          <Pressable onPress={handleSendOtp} disabled={busy === 'send' || resendIn > 0} style={[styles.primaryButton, (busy === 'send' || resendIn > 0) && styles.primaryButtonDisabled]}>
            <Text style={styles.primaryButtonText}>
              {busy === 'send' ? 'Sending…' : resendIn > 0 ? `Resend OTP in ${resendIn}s` : isOtpSent ? 'Resend OTP' : 'Send OTP'}
            </Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.successBox}><Text style={styles.successText}>✅ Mobile number verified</Text></View>
      )}
      {field('state', 'State', (
        <Pressable onPress={() => setStatePickerOpen(true)} style={[styles.input, errorFor('state') && styles.inputError]}>
          <Text style={{ color: values.state ? colors.ink : colors.muted }}>{values.state || 'Select your state'}</Text>
        </Pressable>
      ))}
      {field('district', 'District', (
        <TextInput style={[styles.input, errorFor('district') && styles.inputError]} placeholder="e.g. Nashik" value={values.district} onChangeText={(v) => setField('district', v)} onBlur={() => touch('district')} />
      ))}
      {field('password', 'Password', (
        <TextInput style={[styles.input, errorFor('password') && styles.inputError]} placeholder="Minimum 6 characters" value={values.password} onChangeText={(v) => setField('password', v)} onBlur={() => touch('password')} secureTextEntry={!showPassword} autoComplete="new-password" />
      ))}
      {field('confirmPassword', 'Confirm Password', (
        <TextInput style={[styles.input, errorFor('confirmPassword') && styles.inputError]} placeholder="Re-enter password" value={values.confirmPassword} onChangeText={(v) => setField('confirmPassword', v)} onBlur={() => touch('confirmPassword')} secureTextEntry={!showConfirmPassword} autoComplete="new-password" />
      ))}
      <Text style={styles.mutedText}>By signing up, you agree to use FarmAssist advice as guidance and to verify important decisions with your local agriculture officer.</Text>
      <Pressable onPress={handleSignUp} disabled={!isOtpVerified || busy === 'submit'} style={[styles.primaryButton, (!isOtpVerified || busy === 'submit') && styles.primaryButtonDisabled]}>
        <Text style={styles.primaryButtonText}>{busy === 'submit' ? 'Creating account…' : 'Create Account'}</Text>
      </Pressable>
      <Pressable onPress={() => router.push('/(auth)/login')} style={s.signup}>
        <Text style={styles.mutedText}>Already have an account? <Text style={styles.linkText}>Login</Text></Text>
      </Pressable>
      <Modal visible={statePickerOpen} animationType="slide" onRequestClose={() => setStatePickerOpen(false)}>
        <View style={s.modal}>
          <Text style={s.modalTitle}>Select your state</Text>
          <FlatList
            data={INDIAN_STATES}
            keyExtractor={(item) => item}
            renderItem={({ item }) => (
              <Pressable
                style={s.stateRow}
                onPress={() => { setField('state', item); touch('state'); setStatePickerOpen(false); }}
              >
                <Text style={s.stateText}>{item}</Text>
              </Pressable>
            )}
          />
          <Pressable onPress={() => setStatePickerOpen(false)} style={styles.secondaryButton}>
            <Text style={styles.secondaryButtonText}>Close</Text>
          </Pressable>
        </View>
      </Modal>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  logoWrap: { alignItems: 'center', marginTop: 24, marginBottom: 20 },
  logo: { fontSize: 48 },
  appTitle: { fontSize: 26, fontWeight: '800', color: colors.greenDeep, marginTop: 8 },
  appSub: { color: colors.muted, marginTop: 2 },
  field: { marginBottom: 14 },
  devOtp: { color: colors.amber, fontSize: 13, marginTop: 6 },
  signup: { alignItems: 'center', marginTop: 20 },
  modal: { flex: 1, backgroundColor: colors.greenBg, padding: 16, paddingTop: 48 },
  modalTitle: { fontSize: 20, fontWeight: '800', color: colors.ink, marginBottom: 12 },
  stateRow: { backgroundColor: colors.surface, borderRadius: 10, padding: 14, marginBottom: 8, borderWidth: 1, borderColor: colors.border },
  stateText: { fontSize: 16, color: colors.ink },
});
