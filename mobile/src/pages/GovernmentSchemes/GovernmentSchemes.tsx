import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import API, { apiError } from '../../services/api';
import { colors } from '../../theme/colors';
import { styles } from '../../theme/styles';
import PageHeader from '../../components/PageHeader';
import Loading from '../../components/Loading';
import ErrorCard from '../../components/ErrorCard';
import EmptyState from '../../components/EmptyState';
import { formatDate } from '../../utils/format';

interface Scheme {
  _id: string;
  name: string;
  fullName: string;
  description: string;
  amount?: string;
  eligibility: string[];
  benefits: string[];
  timing?: string;
  applyButton: boolean;
  applyLink?: string;
  icon: string;
  iconColor?: string;
  type: string;
  eligible: boolean | null;
  reasons: string[];
  applied: boolean;
  appliedDate: string | null;
  applicationStatus: string | null;
}

const TABS = ['All', 'Eligible', 'Subsidies', 'Applied'] as const;
type Tab = (typeof TABS)[number];

const TAB_LABEL: Record<Tab, string> = {
  All: 'All',
  Eligible: 'For you',
  Subsidies: 'Subsidies',
  Applied: 'My applications',
};

const TYPE_LABEL: Record<string, string> = {
  'income-support': 'Income support',
  insurance: 'Insurance',
  credit: 'Credit',
  advisory: 'Advisory',
  subsidy: 'Subsidy',
  'capacity-building': 'Training',
};

export default function GovSchemes() {
  const router = useRouter();
  const [schemes, setSchemes] = useState<Scheme[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [tab, setTab] = useState<Tab>('All');
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setLoadError('');
      const res = await API.get<Scheme[]>('/schemes');
      setSchemes(res.data);
    } catch (err) {
      setLoadError(apiError(err, 'Could not load schemes'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  // Refresh application state every time the user returns (website: useIonViewWillEnter).
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const counts = useMemo(
    () => ({
      All: schemes.length,
      Eligible: schemes.filter((s) => s.eligible).length,
      Subsidies: schemes.filter((s) => s.type === 'subsidy').length,
      Applied: schemes.filter((s) => s.applied).length,
    }),
    [schemes],
  );

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return schemes
      .filter((s) => {
        if (tab === 'Eligible' && !s.eligible) return false;
        if (tab === 'Subsidies' && s.type !== 'subsidy') return false;
        if (tab === 'Applied' && !s.applied) return false;
        if (!term) return true;
        return [s.name, s.fullName, s.description, ...(s.eligibility || []), ...(s.benefits || [])]
          .join(' ')
          .toLowerCase()
          .includes(term);
      })
      .sort((a, b) => Number(b.eligible === true) - Number(a.eligible === true));
  }, [schemes, tab, search]);

  const needsProfile = schemes.some((s) => s.eligible === null);

  const apply = async (scheme: Scheme) => {
    // Opens the official scheme site in the device browser (website: window.open).
    if (scheme.applyLink) {
      try {
        await Linking.openURL(scheme.applyLink);
      } catch {
        Alert.alert('Could not open link', 'The official scheme page could not be opened.');
        return;
      }
    }
    if (scheme.applied) return;
    try {
      await API.post('/schemes/apply', { schemeId: scheme._id });
      setSchemes((prev) =>
        prev.map((s) =>
          s._id === scheme._id
            ? { ...s, applied: true, appliedDate: new Date().toISOString(), applicationStatus: 'Applied' }
            : s,
        ),
      );
      Alert.alert('Application tracked', `${scheme.name} added to your applications`);
    } catch (err) {
      Alert.alert('Could not apply', apiError(err));
    }
  };

  const withdraw = (scheme: Scheme) => {
    Alert.alert('Withdraw application?', `"${scheme.name}" will be removed from your tracked applications.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Withdraw',
        style: 'destructive',
        onPress: async () => {
          try {
            await API.delete(`/schemes/apply/${scheme._id}`);
            setSchemes((prev) =>
              prev.map((s) => (s._id === scheme._id ? { ...s, applied: false, appliedDate: null } : s)),
            );
          } catch (err) {
            Alert.alert('Could not withdraw', apiError(err));
          }
        },
      },
    ]);
  };

  if (loading && schemes.length === 0) return <Loading text="Loading government schemes…" />;

  const emptyTitle =
    tab === 'Applied' ? 'No applications yet' : schemes.length ? 'No schemes match' : 'No schemes available';
  const emptyText =
    tab === 'Applied'
      ? 'Schemes you apply for from FarmAssist are tracked here.'
      : schemes.length
        ? 'Try another tab or search term.'
        : 'Run the scheme seed script on the server to load scheme data.';

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.scrollContent}>
      <PageHeader title="Government Schemes" subtitle="Subsidies, insurance & credit for farmers" />

      {!loadError &&
        (needsProfile ? (
          <Pressable style={[s.banner, s.bannerWarn]} onPress={() => router.push('/(tabs)/profile?setup=1' as never)}>
            <Text style={s.bannerIcon}>📝</Text>
            <View style={s.bannerText}>
              <Text style={s.bannerTitle}>Check your eligibility</Text>
              <Text style={styles.mutedText}>Add your farm area in your profile to see which schemes you qualify for →</Text>
            </View>
          </Pressable>
        ) : (
          <View style={s.banner}>
            <Text style={s.bannerIcon}>🎯</Text>
            <View style={s.bannerText}>
              <Text style={s.bannerTitle}>
                You may be eligible for {counts.Eligible} of {counts.All} schemes
              </Text>
              <Text style={styles.mutedText}>
                Based on your farm area and crops.{' '}
                {counts.Applied ? `${counts.Applied} application${counts.Applied > 1 ? 's' : ''} tracked.` : ''}
              </Text>
            </View>
          </View>
        ))}

      <View style={s.searchWrap}>
        <Text style={s.searchIcon}>🔍</Text>
        <TextInput
          style={s.searchInput}
          placeholder="Search schemes, benefits…"
          value={search}
          onChangeText={setSearch}
          returnKeyType="search"
          clearButtonMode="while-editing"
        />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.tabs} contentContainerStyle={s.tabsContent}>
        {TABS.map((t) => (
          <Pressable key={t} style={[s.tab, tab === t && s.tabActive]} onPress={() => setTab(t)}>
            <Text style={[s.tabText, tab === t && s.tabTextActive]}>
              {TAB_LABEL[t]} ({counts[t]})
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      {loadError ? (
        <ErrorCard message={loadError} onRetry={load} />
      ) : filtered.length === 0 ? (
        <EmptyState icon="📋" text={`${emptyTitle}
${emptyText}`} />
      ) : (
        filtered.map((scheme) => {
          const open = expanded === scheme._id;
          return (
            <View key={scheme._id} style={[styles.card, scheme.eligible && s.cardEligible]}>
              <View style={s.head}>
                <Text style={[s.icon, scheme.iconColor ? { color: scheme.iconColor } : null]}>{scheme.icon}</Text>
                <View style={s.titleWrap}>
                  <Text style={s.name}>{scheme.name}</Text>
                  <Text style={styles.mutedText}>{scheme.fullName}</Text>
                </View>
                <Text style={s.typeBadge}>{TYPE_LABEL[scheme.type] || scheme.type}</Text>
              </View>

              <Text style={s.desc}>{scheme.description}</Text>

              <View style={s.tags}>
                {scheme.amount ? <Text style={s.amount}>💰 {scheme.amount}</Text> : null}
                {scheme.timing ? <Text style={s.timing}>⏰ {scheme.timing}</Text> : null}
              </View>

              {scheme.eligible !== null && (
                <View style={[s.elig, scheme.eligible ? s.eligYes : s.eligNo]}>
                  <Text style={s.eligTitle}>{scheme.eligible ? '✓ You appear eligible' : '✕ Not eligible yet'}</Text>
                  {scheme.reasons?.length > 0 ? (
                    <Text style={styles.mutedText}>{scheme.reasons.join(' · ')}</Text>
                  ) : null}
                </View>
              )}

              {open && (
                <View style={s.details}>
                  <Text style={s.subTitle}>Who can apply</Text>
                  {(scheme.eligibility || []).map((e, i) => (
                    <Text key={i} style={s.detailLine}>✓ {e}</Text>
                  ))}
                  <Text style={[s.subTitle, s.subTitleGap]}>Benefits</Text>
                  {(scheme.benefits || []).map((b, i) => (
                    <Text key={i} style={s.detailLine}>• {b}</Text>
                  ))}
                </View>
              )}

              <View style={s.actions}>
                <Pressable style={styles.secondaryButton} onPress={() => setExpanded(open ? null : scheme._id)}>
                  <Text style={styles.secondaryButtonText}>{open ? 'Hide details' : 'View details'}</Text>
                </Pressable>
                {scheme.applied ? (
                  <View style={s.appliedRow}>
                    <Text style={[s.typeBadge, s.appliedBadge]}>
                      Applied {formatDate(scheme.appliedDate, { day: 'numeric', month: 'short' })}
                    </Text>
                    <Pressable onPress={() => withdraw(scheme)}>
                      <Text style={styles.linkText}>Undo</Text>
                    </Pressable>
                  </View>
                ) : scheme.applyButton ? (
                  <Pressable style={styles.primaryButton} onPress={() => apply(scheme)}>
                    <Text style={styles.primaryButtonText}>Apply on official site ↗</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          );
        })
      )}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    marginBottom: 12,
  },
  bannerWarn: { backgroundColor: colors.warnBg, borderColor: colors.amber },
  bannerIcon: { fontSize: 24 },
  bannerText: { flex: 1 },
  bannerTitle: { fontSize: 15, fontWeight: '700', color: colors.ink },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    marginBottom: 12,
  },
  searchIcon: { fontSize: 16, marginRight: 8 },
  searchInput: { flex: 1, fontSize: 16, color: colors.ink, paddingVertical: 12 },
  tabs: { marginBottom: 12 },
  tabsContent: { gap: 8, paddingRight: 4 },
  tab: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: colors.surface,
  },
  tabActive: { backgroundColor: colors.greenMid, borderColor: colors.greenMid },
  tabText: { fontSize: 14, fontWeight: '600', color: colors.ink },
  tabTextActive: { color: '#fff' },
  cardEligible: { borderColor: colors.greenMid },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  icon: { fontSize: 28 },
  titleWrap: { flex: 1 },
  name: { fontSize: 16, fontWeight: '700', color: colors.ink },
  typeBadge: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.inkSecondary,
    backgroundColor: colors.greenBg,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    overflow: 'hidden',
  },
  desc: { fontSize: 14, color: colors.inkSecondary, lineHeight: 20, marginTop: 10 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  amount: { fontSize: 13, fontWeight: '700', color: colors.greenDeep, backgroundColor: colors.greenPale, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4, overflow: 'hidden' },
  timing: { fontSize: 13, fontWeight: '600', color: colors.inkSecondary, backgroundColor: colors.greenBg, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4, overflow: 'hidden' },
  elig: { borderRadius: 10, padding: 10, marginTop: 10 },
  eligYes: { backgroundColor: colors.greenPale },
  eligNo: { backgroundColor: colors.errorBg },
  eligTitle: { fontSize: 14, fontWeight: '700', color: colors.ink },
  details: { marginTop: 12, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12 },
  subTitle: { fontSize: 13, fontWeight: '700', color: colors.ink, marginBottom: 4 },
  subTitleGap: { marginTop: 12 },
  detailLine: { fontSize: 14, color: colors.inkSecondary, lineHeight: 20 },
  actions: { marginTop: 12, gap: 8 },
  appliedRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 4 },
  appliedBadge: { backgroundColor: colors.greenPale, color: colors.greenDeep },
});
