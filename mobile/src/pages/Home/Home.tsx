import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import API, { apiError } from '../../services/api';
import { getPosition } from '../../utils/geo';
import { getUserName, setUserName } from '../../utils/auth';
import { formatDate, greeting, relativeDay, timeAgo, weatherInfo } from '../../utils/format';
import { colors } from '../../theme/colors';
import { styles } from '../../theme/styles';
import Loading from '../../components/Loading';
import ErrorCard from '../../components/ErrorCard';

interface DashboardAlert { type: string; severity: 'warning' | 'info'; icon: string; text: string; time: string | null; link?: string }
interface DashboardTask { id: string; crop: string; type: string; label: string; stage?: string; date: string; overdue: boolean }
interface Dashboard {
  user: { name: string };
  profile: { state?: string; district?: string; farmArea?: string; completed?: boolean } | null;
  season: string;
  stats: { activeCrops: number; completedCrops: number; pendingTasks: number; overdueTasks: number; schemesApplied: number };
  activeCrops: { id: string; name: string; stage: string; area: number; unit: string }[];
  tasks: DashboardTask[];
  alerts: DashboardAlert[];
}
interface WeatherData {
  location: string;
  current: { temperature: number; humidity: number; windspeed: number; weathercode: number };
  daily: { precipitation_probability_max: number[]; temperature_2m_max: number[]; temperature_2m_min: number[] };
  alerts: { type: string; title: string; description: string }[];
}

const TASK_ICON: Record<string, string> = { fertilizer: '🌿', irrigation: '💧', pest_check: '🐛', harvest: '🌾' };

const FEATURES = [
  { icon: '🌱', title: 'Crop Calendar', sub: 'Sowing & harvest timeline', color: '#16A34A', bg: '#DCFCE7', url: '/crop-calendar' },
  { icon: '🧪', title: 'Fertilizer Guide', sub: 'Exact dose for your soil', color: '#2563EB', bg: '#DBEAFE', url: '/fertilizer' },
  { icon: '📸', title: 'Disease Detection', sub: 'AI leaf scan & treatment', color: '#DC2626', bg: '#FEE2E2', url: '/disease-detection' },
  { icon: '🌤️', title: 'Weather', sub: 'Forecast & farm advisory', color: '#0284C7', bg: '#E0F2FE', url: '/weather' },
  { icon: '📈', title: 'Yield Prediction', sub: 'Expected harvest', color: '#7C3AED', bg: '#EDE9FE', url: '/yeild-prediction' },
  { icon: '💰', title: 'Market Prices', sub: 'Live mandi rates', color: '#CA8A04', bg: '#FEF9C3', url: '/(tabs)/market-price' },
  { icon: '📋', title: 'Gov. Schemes', sub: 'Subsidies & insurance', color: '#4F46E5', bg: '#E0E7FF', url: '/gov-schemes' },
  { icon: '🛒', title: 'Buy & Sell', sub: 'Equipment marketplace', color: '#0D9488', bg: '#CCFBF1', url: '/buy-sell' },
  { icon: '👥', title: 'Community', sub: 'Ask farmers & experts', color: '#E11D48', bg: '#FFE4E6', url: '/(tabs)/community' },
  { icon: '📄', title: 'Crop Reports', sub: 'Download a professional report', color: '#0F4A1E', bg: '#DCFCE7', url: '/crop-reports' },
];

export default function Home() {
  const router = useRouter();
  const [dash, setDash] = useState<Dashboard | null>(null);
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [weatherError, setWeatherError] = useState('');
  const [loading, setLoading] = useState(true);
  const [dashError, setDashError] = useState('');
  const [userName, setUserNameState] = useState('Farmer');

  const greet = greeting();
  const today = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  const loadDashboard = useCallback(async () => {
    try {
      const res = await API.get<Dashboard>('/dashboard');
      setDash(res.data);
      setDashError('');
      if (res.data.user?.name) {
        await setUserName(res.data.user.name);
        setUserNameState(res.data.user.name);
      }
    } catch (e) {
      setDashError(apiError(e, 'Could not load your farm overview.'));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadWeather = useCallback(async () => {
    setWeatherError('');
    const pos = await getPosition(6000);
    try {
      const res = await API.get<WeatherData>('/weather', {
        params: pos ? { latitude: pos.lat, longitude: pos.lon } : {},
      });
      setWeather(res.data);
    } catch {
      setWeatherError('Weather unavailable');
    }
  }, []);

  useEffect(() => { loadWeather(); }, [loadWeather]);
  useEffect(() => { getUserName().then(setUserNameState); loadDashboard(); }, [loadDashboard]);
  // Refresh counts and alerts every time the user returns to Home (website: useIonViewWillEnter).
  useFocusEffect(useCallback(() => { loadDashboard(); }, [loadDashboard]));

  const rainToday = weather?.daily?.precipitation_probability_max?.[0];
  const cond = weatherInfo(weather?.current?.weathercode);
  const weatherSummary = useMemo(() => {
    if (!weather) return weatherError || 'Fetching weather…';
    if ((rainToday ?? 0) >= 70) return 'Heavy rain likely — hold irrigation and spraying';
    if ((rainToday ?? 0) >= 40) return 'Chance of rain today — plan field work early';
    if ((weather.current.windspeed ?? 0) > 18) return 'Windy — avoid spraying today';
    return `${cond.text} — good day for field work`;
  }, [weather, weatherError, rainToday, cond.text]);

  const alerts: DashboardAlert[] = useMemo(() => {
    const wx: DashboardAlert[] = (weather?.alerts || []).map((a) => ({
      type: 'weather',
      severity: a.type === 'warning' ? 'warning' : 'info',
      icon: a.type === 'warning' ? '⛈️' : '🌦️',
      text: `${a.title}. ${a.description}`,
      time: null,
      link: '/weather',
    }));
    return [...wx, ...(dash?.alerts || [])];
  }, [weather, dash]);

  const go = (url: string) => router.push(url as never);
  const temp = weather ? `${Math.round(weather.current.temperature)}°C` : '--';
  const heroSub = loading
    ? 'Loading your farm overview…'
    : dash?.stats.overdueTasks
      ? `You have ${dash.stats.overdueTasks} overdue farm task${dash.stats.overdueTasks > 1 ? 's' : ''}. Let's catch up.`
      : dash?.stats.activeCrops
        ? `${dash.stats.activeCrops} crop${dash.stats.activeCrops > 1 ? 's' : ''} growing${dash.profile?.district ? ` in ${dash.profile.district}` : ''}. ${dash.stats.pendingTasks ? `${dash.stats.pendingTasks} task${dash.stats.pendingTasks > 1 ? 's' : ''} this week.` : 'No tasks due this week.'}`
        : 'Add your first crop to get a personalised farm plan.';

  if (loading && !dash) return <Loading text="Loading your farm overview…" />;

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.scrollContent}>
      <View style={s.topbar}>
        <View style={s.brand}><Text style={s.brandLeaf}>🌾</Text><Text style={s.brandName}>FarmAssist</Text></View>
        <View style={s.topRight}>
          <Text style={s.date}>{today}</Text>
          <Pressable onPress={() => go('/(tabs)/profile')} style={s.avatar} accessibilityLabel="Open profile">
            <Text style={s.avatarText}>{userName.charAt(0).toUpperCase()}</Text>
          </Pressable>
        </View>
      </View>

      <View style={s.hero}>
        <Text style={s.greet}>{greet.icon} {greet.text}{dash?.season ? ` · ${dash.season} season` : ''}</Text>
        <Text style={s.heroTitle}>Welcome back, {userName}!</Text>
        <Text style={s.heroSub}>{heroSub}</Text>
        <View style={s.pills}>
          <Pressable style={s.pill} onPress={() => go('/(tabs)/add-crop')}>
            <Text style={s.pillIcon}>🌱</Text>
            <Text style={s.pillVal}>{dash?.stats.activeCrops ?? '–'}</Text>
            <Text style={s.pillLbl}>Active crops</Text>
          </Pressable>
          <Pressable style={s.pill} onPress={() => go('/crop-calendar')}>
            <Text style={s.pillIcon}>📅</Text>
            <Text style={s.pillVal}>{dash?.stats.pendingTasks ?? '–'}</Text>
            <Text style={s.pillLbl}>Tasks this week</Text>
          </Pressable>
          <Pressable style={s.pill} onPress={() => go('/weather')}>
            <Text style={s.pillIcon}>{weather ? cond.icon : '🌡️'}</Text>
            <Text style={s.pillVal}>{temp}</Text>
            <Text style={s.pillLbl}>Local temp</Text>
          </Pressable>
        </View>
      </View>

      {dashError ? <ErrorCard message={dashError} onRetry={loadDashboard} /> : null}

      <View style={styles.card}>
        <View style={s.secHead}>
          <Text style={s.secTitle}>📅 Upcoming farm tasks</Text>
          <Pressable onPress={() => go('/crop-calendar')}><Text style={styles.linkText}>Open calendar →</Text></Pressable>
        </View>
        {dash?.tasks?.length ? dash.tasks.map((t) => (
          <Pressable key={t.id} style={s.taskRow} onPress={() => go('/crop-calendar')}>
            <Text style={s.taskIcon}>{TASK_ICON[t.type] || '📌'}</Text>
            <View style={s.taskBody}>
              <Text style={s.taskTitle}>{t.label} · {t.crop}</Text>
              <Text style={styles.mutedText}>{t.stage}</Text>
            </View>
            <Text style={[s.taskWhen, t.overdue && s.overdue]}>{relativeDay(t.date)}</Text>
          </Pressable>
        )) : (
          <Text style={styles.mutedText}>
            {dash?.stats.activeCrops
              ? 'No tasks due in the next 7 days. Generate a schedule in the Crop Calendar to get reminders.'
              : 'Add a crop and generate its calendar to see irrigation, fertilizer and harvest reminders here.'}
          </Text>
        )}
      </View>

      <Text style={s.secLabel}>All Features</Text>
      <View style={s.grid}>
        {FEATURES.map((f) => (
          <Pressable key={f.url} style={[styles.card, s.gridItem]} onPress={() => go(f.url)}>
            <View style={[s.featIcon, { backgroundColor: f.bg }]}><Text style={s.featEmoji}>{f.icon}</Text></View>
            <Text style={s.featTitle}>{f.title}</Text>
            <Text style={styles.mutedText}>{f.sub}</Text>
          </Pressable>
        ))}
      </View>

      <Pressable style={styles.card} onPress={() => go('/weather')}>
        <Text style={styles.mutedText}>📍 {weather?.location || (weatherError ? 'Location unavailable' : 'Locating…')}</Text>
        <Text style={s.wxTemp}>{temp} {weather ? cond.icon : ''}</Text>
        <Text style={styles.mutedText}>{weatherSummary}</Text>
        <View style={s.wxRow}>
          <Text style={s.wxItem}>💧 {weather ? `${Math.round(weather.current.humidity)}%` : '--'} Humidity</Text>
          <Text style={s.wxItem}>💨 {weather ? `${Math.round(weather.current.windspeed)} km/h` : '--'} Wind</Text>
          <Text style={s.wxItem}>🌧️ {rainToday !== undefined ? `${rainToday}%` : '--'} Rain</Text>
        </View>
      </Pressable>

      <View style={styles.card}>
        <View style={s.secHead}>
          <Text style={s.secTitle}>Alerts for you</Text>
          {alerts.length > 0 ? <Text style={s.badge}>{alerts.length}</Text> : null}
        </View>
        {alerts.length === 0 && !loading ? <Text style={styles.mutedText}>All clear — no alerts right now. 🌿</Text> : null}
        {alerts.map((a, i) => (
          <Pressable key={i} style={s.alertRow} onPress={() => a.link && go(a.link)}>
            <Text style={s.alertIcon}>{a.icon}</Text>
            <View style={s.taskBody}>
              <Text style={s.alertText}>{a.text}</Text>
              {a.time ? <Text style={styles.mutedText}>{a.type === 'task' ? relativeDay(a.time) : timeAgo(a.time)}</Text> : null}
            </View>
          </Pressable>
        ))}
      </View>

      <View style={styles.card}>
        <Text style={s.secTitle}>Farm summary</Text>
        <View style={s.sumRow}><Text style={styles.mutedText}>Location</Text><Text style={s.sumVal}>{[dash?.profile?.district, dash?.profile?.state].filter(Boolean).join(', ') || '—'}</Text></View>
        <View style={s.sumRow}><Text style={styles.mutedText}>Total farm area</Text><Text style={s.sumVal}>{dash?.profile?.farmArea ? `${dash.profile.farmArea} acres` : '—'}</Text></View>
        <View style={s.sumRow}><Text style={styles.mutedText}>Crops growing</Text><Text style={[s.sumVal, s.sumGreen]}>{dash?.activeCrops?.length ? dash.activeCrops.map((c) => c.name).join(', ') : 'None yet'}</Text></View>
        <View style={s.sumRow}><Text style={styles.mutedText}>Harvested</Text><Text style={s.sumVal}>{dash?.stats.completedCrops ?? 0} crops</Text></View>
        {dash?.profile && !dash.profile.completed ? (
          <Pressable onPress={() => go('/(tabs)/profile?setup=1')} style={styles.secondaryButton}>
            <Text style={styles.secondaryButtonText}>Complete your profile</Text>
          </Pressable>
        ) : null}
        <Pressable onPress={() => go('/(tabs)/add-crop')} style={styles.primaryButton}>
          <Text style={styles.primaryButtonText}>+ Add New Crop</Text>
        </Pressable>
        <Text style={[styles.mutedText, s.updated]}>Updated {formatDate(new Date(), { hour: '2-digit', minute: '2-digit' })}</Text>
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  topbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  brandLeaf: { fontSize: 26 },
  brandName: { fontSize: 20, fontWeight: '800', color: colors.greenDeep },
  topRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  date: { fontSize: 11, color: colors.muted, maxWidth: 120, textAlign: 'right' },
  avatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.greenMid, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  hero: { backgroundColor: colors.greenDeep, borderRadius: 16, padding: 18, marginBottom: 12 },
  greet: { color: '#DCFCE7', fontSize: 13, fontWeight: '600' },
  heroTitle: { color: '#fff', fontSize: 26, fontWeight: '800', marginTop: 8, lineHeight: 32 },
  heroSub: { color: '#DCFCE7', fontSize: 14, lineHeight: 20, marginTop: 8 },
  pills: { flexDirection: 'row', gap: 10, marginTop: 16 },
  pill: { flex: 1, backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: 12, padding: 12, alignItems: 'center' },
  pillIcon: { fontSize: 20 },
  pillVal: { color: '#fff', fontSize: 18, fontWeight: '800', marginTop: 4 },
  pillLbl: { color: '#DCFCE7', fontSize: 11, marginTop: 2, textAlign: 'center' },
  secHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  secTitle: { fontSize: 16, fontWeight: '700', color: colors.ink },
  secLabel: { fontSize: 15, fontWeight: '700', color: colors.ink, marginVertical: 4 },
  taskRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.border },
  taskIcon: { fontSize: 20 },
  taskBody: { flex: 1 },
  taskTitle: { fontSize: 14, fontWeight: '600', color: colors.ink },
  taskWhen: { fontSize: 12, color: colors.muted },
  overdue: { color: colors.error, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  gridItem: { width: '48%' },
  featIcon: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  featEmoji: { fontSize: 22 },
  featTitle: { fontSize: 14, fontWeight: '700', color: colors.ink },
  wxTemp: { fontSize: 32, fontWeight: '800', color: colors.ink, marginVertical: 6 },
  wxRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 },
  wxItem: { fontSize: 12, color: colors.inkSecondary },
  badge: { backgroundColor: colors.error, color: '#fff', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2, fontSize: 12, fontWeight: '700', overflow: 'hidden' },
  alertRow: { flexDirection: 'row', gap: 10, paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.border },
  alertIcon: { fontSize: 20 },
  alertText: { fontSize: 14, color: colors.ink, lineHeight: 19 },
  sumRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.border },
  sumVal: { fontSize: 14, fontWeight: '600', color: colors.ink, textAlign: 'right', flexShrink: 1 },
  sumGreen: { color: colors.greenMid },
  updated: { textAlign: 'center', marginTop: 10 },
});
