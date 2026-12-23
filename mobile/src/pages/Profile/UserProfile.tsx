import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import API, { apiError } from '../../services/api';
import { clearSession, setUserName } from '../../utils/auth';
import { INDIAN_STATES, LANGUAGES } from '../../utils/constants';
import { colorFor, formatDate, initials } from '../../utils/format';
import { colors } from '../../theme/colors';
import { styles } from '../../theme/styles';
import PageHeader from '../../components/PageHeader';
import Loading from '../../components/Loading';
import ErrorCard from '../../components/ErrorCard';

interface ProfileResponse {
  user: { _id: string; name: string; phone: string; email?: string; createdAt: string };
  profile: {
    state?: string;
    district?: string;
    farmArea?: string;
    languagePreference?: string;
    profileCompleted?: boolean;
  } | null;
  stats: {
    activeCrops: number;
    completedCrops: number;
    forumPosts: number;
    forumReplies: number;
    listings: number;
    schemesApplied: number;
    diseaseScans: number;
  };
}

interface FormState {
  name: string;
  state: string;
  district: string;
  farmArea: string;
  languagePreference: string;
}

const EMPTY_FORM: FormState = { name: '', state: '', district: '', farmArea: '', languagePreference: 'English' };

type PickerKind = 'state' | 'language' | null;

export default function Profile() {
  const router = useRouter();
  const { setup } = useLocalSearchParams<{ setup?: string }>();

  const [data, setData] = useState<ProfileResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [picker, setPicker] = useState<PickerKind>(null);
  const hasData = useRef(false);

  // Onboarding when ?setup=1, or whenever the profile is still incomplete (same as the website).
  const setupMode = setup === '1' || (data !== null && !data.profile?.profileCompleted);
  const completed = !!data?.profile?.profileCompleted;

  const fillForm = (d: ProfileResponse) =>
    setForm({
      name: d.user.name || '',
      state: d.profile?.state || '',
      district: d.profile?.district || '',
      farmArea: d.profile?.farmArea || '',
      languagePreference: d.profile?.languagePreference || 'English',
    });

  const load = useCallback(async () => {
    try {
      setLoadError('');
      const res = await API.get<ProfileResponse>('/profile');
      setData(res.data);
      hasData.current = true;
      fillForm(res.data);
      if (!res.data.profile?.profileCompleted) setEditing(true);
    } catch (err) {
      setLoadError(apiError(err, 'Could not load your profile'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  // Stats change as the user adds crops, posts, etc. — refresh on focus (website: useIonViewWillEnter).
  // hasData is a ref (not state) so the focus callback stays stable and cannot re-trigger itself.
  useFocusEffect(useCallback(() => { if (hasData.current) load(); }, [load]));

  const setField = (key: keyof FormState, value: string) => setForm((prev) => ({ ...prev, [key]: value }));

  const handleSave = async () => {
    setError('');
    setNotice('');
    if (form.name.trim().length < 3) return setError('Name must be at least 3 characters');
    if (!form.state || !form.district.trim()) return setError('State and district are required');
    if (!(Number(form.farmArea) > 0)) return setError('Enter your total farm area in acres');

    try {
      setSaving(true);
      const wasSetup = !data?.profile?.profileCompleted;
      await API.post('/profile', { ...form, name: form.name.trim(), district: form.district.trim(), farmArea: Number(form.farmArea) });
      await setUserName(form.name.trim());
      await load();
      setEditing(false);
      setNotice('Profile saved');
      if (wasSetup) router.replace('/(tabs)/home' as never);
    } catch (err) {
      setError(apiError(err, 'Failed to save profile'));
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = () =>
    Alert.alert('Logout?', 'You will need your mobile number and password to login again.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Logout',
        style: 'destructive',
        onPress: async () => {
          await clearSession();
          router.replace('/(auth)/login' as never);
        },
      },
    ]);

  const go = (url: string) => router.push(url as never);

  const retry = () => { setLoading(true); load(); };

  if (loading && !data) return <Loading text="Loading your profile…" />;

  if (!data) {
    return (
      <View style={styles.page}>
        <PageHeader title="My Profile" backTo={false} />
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <ErrorCard message={loadError || 'Profile unavailable'} onRetry={retry} />
        </ScrollView>
      </View>
    );
  }

  const { user, profile, stats } = data;
  const location = [profile?.district, profile?.state].filter(Boolean).join(', ');

  const STATS = [
    { label: 'Crops growing', value: stats.activeCrops, icon: '🌱', url: '/(tabs)/add-crop' },
    { label: 'Harvested', value: stats.completedCrops, icon: '🌾', url: '/(tabs)/add-crop' },
    { label: 'Questions asked', value: stats.forumPosts, icon: '💬', url: '/(tabs)/community' },
    { label: 'Replies given', value: stats.forumReplies, icon: '🤝', url: '/(tabs)/community' },
    { label: 'Equipment listed', value: stats.listings, icon: '🚜', url: '/buy-sell' },
    { label: 'Schemes applied', value: stats.schemesApplied, icon: '📋', url: '/gov-schemes' },
    { label: 'Disease scans', value: stats.diseaseScans, icon: '📸', url: '/disease-detection' },
  ];

  const pickerItems = picker === 'state' ? INDIAN_STATES : LANGUAGES;
  const pickerTitle = picker === 'state' ? 'Select your state' : 'Preferred language';

  return (
    <View style={styles.page}>
      <PageHeader
        title={setupMode && !completed ? 'Complete your profile' : 'My Profile'}
        backTo={completed ? '/(tabs)/home' : false}
        actions={
          !editing ? (
            <Pressable onPress={() => { fillForm(data); setEditing(true); }} style={s.editBtn}>
              <Text style={s.editBtnText}>✏️ Edit</Text>
            </Pressable>
          ) : undefined
        }
      />
      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        {notice ? (
          <View style={styles.successBox}><Text style={styles.successText}>{notice}</Text></View>
        ) : null}
        {loadError ? <ErrorCard message={loadError} onRetry={load} /> : null}

        <View style={styles.card}>
          <View style={s.hero}>
            <View style={[s.avatar, { backgroundColor: colorFor(user._id) }]}>
              <Text style={s.avatarText}>{initials(user.name)}</Text>
            </View>
            <View style={s.heroText}>
              <Text style={s.name}>{user.name}</Text>
              {location ? <Text style={styles.mutedText}>📍 {location}</Text> : null}
              {profile?.farmArea ? <Text style={styles.mutedText}>🌾 {profile.farmArea} acres</Text> : null}
              <Text style={styles.mutedText}>
                FarmAssist member since {formatDate(user.createdAt, { month: 'long', year: 'numeric' })}
              </Text>
            </View>
          </View>
        </View>

        {editing ? (
          <View style={styles.card}>
            {!completed ? (
              <View style={[styles.infoBox, s.welcome]}>
                <Text style={styles.infoText}>
                  👋 Welcome to FarmAssist! Tell us about your farm so we can personalise weather, market prices and scheme eligibility for you.
                </Text>
              </View>
            ) : null}
            {error ? (
              <View style={styles.errorBox}><Text style={styles.errorText}>{error}</Text></View>
            ) : null}

            <Text style={styles.label}>Full name *</Text>
            <TextInput
              style={styles.input}
              value={form.name}
              onChangeText={(v) => setField('name', v)}
              autoComplete="name"
              placeholder="Your full name"
            />

            <Text style={[styles.label, s.fieldGap]}>State *</Text>
            <Pressable onPress={() => setPicker('state')} style={styles.input}>
              <Text style={{ color: form.state ? colors.ink : colors.muted }}>{form.state || 'Select state'}</Text>
            </Pressable>

            <Text style={[styles.label, s.fieldGap]}>District *</Text>
            <TextInput
              style={styles.input}
              value={form.district}
              onChangeText={(v) => setField('district', v)}
              placeholder="e.g. Nashik"
            />

            <Text style={[styles.label, s.fieldGap]}>Total farm area (acres) *</Text>
            <TextInput
              style={styles.input}
              value={form.farmArea}
              onChangeText={(v) => setField('farmArea', v.replace(/[^0-9.]/g, ''))}
              keyboardType="decimal-pad"
              placeholder="e.g. 4"
            />

            <Text style={[styles.label, s.fieldGap]}>Preferred language</Text>
            <Pressable onPress={() => setPicker('language')} style={styles.input}>
              <Text style={{ color: colors.ink }}>{form.languagePreference}</Text>
            </Pressable>

            <View style={s.formActions}>
              {completed ? (
                <Pressable onPress={() => { setEditing(false); setError(''); }} style={[styles.secondaryButton, s.actionBtn]}>
                  <Text style={styles.secondaryButtonText}>Cancel</Text>
                </Pressable>
              ) : null}
              <Pressable onPress={handleSave} disabled={saving} style={[styles.primaryButton, s.actionBtn, saving && styles.primaryButtonDisabled]}>
                <Text style={styles.primaryButtonText}>
                  {saving ? 'Saving…' : completed ? 'Save changes' : 'Save & continue'}
                </Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <>
            <Text style={s.secLabel}>Your activity</Text>
            <View style={s.statsGrid}>
              {STATS.map((st) => (
                <Pressable key={st.label} onPress={() => go(st.url)} style={[styles.card, s.stat]}>
                  <Text style={s.statIcon}>{st.icon}</Text>
                  <Text style={s.statValue}>{st.value}</Text>
                  <Text style={s.statLabel}>{st.label}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={s.secLabel}>Account</Text>
            <View style={styles.card}>
              <View style={s.row}>
                <Text style={s.rowIcon}>📞</Text>
                <View style={s.rowBody}>
                  <Text style={s.rowLabel}>Mobile number</Text>
                  <Text style={s.rowValue}>+91 {user.phone}</Text>
                </View>
                <Text style={[s.badge, s.badgeGreen]}>Verified</Text>
              </View>
              <View style={s.row}>
                <Text style={s.rowIcon}>📧</Text>
                <View style={s.rowBody}>
                  <Text style={s.rowLabel}>Email</Text>
                  <Text style={s.rowValue}>{user.email || 'Not added'}</Text>
                </View>
              </View>
              <View style={s.row}>
                <Text style={s.rowIcon}>🌐</Text>
                <View style={s.rowBody}>
                  <Text style={s.rowLabel}>Language</Text>
                  <Text style={s.rowValue}>{profile?.languagePreference || 'English'}</Text>
                </View>
              </View>
              <Pressable onPress={() => go('/(auth)/change-password')} style={s.row}>
                <Text style={s.rowIcon}>🔒</Text>
                <View style={s.rowBody}>
                  <Text style={s.rowLabel}>Security</Text>
                  <Text style={s.rowValue}>Change password</Text>
                </View>
                <Text style={s.chevron}>›</Text>
              </Pressable>
            </View>

            <Pressable onPress={handleLogout} style={[styles.primaryButton, s.logout]}>
              <Text style={styles.primaryButtonText}>🚪 Logout</Text>
            </Pressable>
          </>
        )}
      </ScrollView>

      {/* State / language picker — same modal-with-FlatList pattern as signup. */}
      <Modal visible={picker !== null} animationType="slide" onRequestClose={() => setPicker(null)}>
        <View style={s.modal}>
          <Text style={s.modalTitle}>{pickerTitle}</Text>
          <FlatList
            data={pickerItems}
            keyExtractor={(item) => item}
            renderItem={({ item }) => (
              <Pressable
                style={s.pickerRow}
                onPress={() => {
                  if (picker === 'state') setField('state', item);
                  else setField('languagePreference', item);
                  setPicker(null);
                }}
              >
                <Text style={s.pickerText}>{item}</Text>
              </Pressable>
            )}
          />
          <Pressable onPress={() => setPicker(null)} style={styles.secondaryButton}>
            <Text style={styles.secondaryButtonText}>Close</Text>
          </Pressable>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  editBtn: { backgroundColor: 'rgba(255,255,255,0.16)', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8 },
  editBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  heroText: { flex: 1, gap: 2 },
  avatar: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff', fontWeight: '800', fontSize: 28 },
  name: { fontSize: 20, fontWeight: '800', color: colors.ink },
  welcome: { marginBottom: 14 },
  fieldGap: { marginTop: 14 },
  formActions: { flexDirection: 'row', gap: 10, marginTop: 18 },
  actionBtn: { flex: 1, marginTop: 0 },
  secLabel: { fontSize: 15, fontWeight: '700', color: colors.ink, marginVertical: 4 },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  stat: { width: '48%', alignItems: 'center', paddingVertical: 14 },
  statIcon: { fontSize: 24 },
  statValue: { fontSize: 20, fontWeight: '800', color: colors.ink, marginTop: 4 },
  statLabel: { fontSize: 12, color: colors.muted, textAlign: 'center', marginTop: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderTopWidth: 1, borderTopColor: colors.border },
  rowIcon: { fontSize: 20 },
  rowBody: { flex: 1 },
  rowLabel: { fontSize: 13, color: colors.muted },
  rowValue: { fontSize: 15, fontWeight: '600', color: colors.ink, marginTop: 1 },
  badge: { fontSize: 12, fontWeight: '700', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, overflow: 'hidden' },
  badgeGreen: { backgroundColor: colors.greenPale, color: colors.greenDeep },
  chevron: { fontSize: 22, color: colors.muted },
  logout: { backgroundColor: colors.error, marginTop: 4 },
  modal: { flex: 1, backgroundColor: colors.greenBg, padding: 16, paddingTop: 48 },
  modalTitle: { fontSize: 20, fontWeight: '800', color: colors.ink, marginBottom: 12 },
  pickerRow: { backgroundColor: colors.surface, borderRadius: 10, padding: 14, marginBottom: 8, borderWidth: 1, borderColor: colors.border },
  pickerText: { fontSize: 16, color: colors.ink },
});
