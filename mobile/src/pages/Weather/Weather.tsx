import { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import API, { apiError } from '../../services/api';
import { getPosition } from '../../utils/geo';
import { weatherInfo } from '../../utils/format';
import { colors } from '../../theme/colors';
import { styles } from '../../theme/styles';
import PageHeader from '../../components/PageHeader';
import Loading from '../../components/Loading';
import ErrorCard from '../../components/ErrorCard';

interface WeatherResponse {
  location: string;
  locationSource: 'gps' | 'profile';
  coords: { lat: number; lon: number };
  fetchedAt: string;
  current: {
    temperature: number;
    apparentTemperature?: number;
    humidity: number;
    windspeed: number;
    weathercode: number;
    time?: string;
  };
  daily: {
    time: string[];
    weathercode: number[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    precipitation_probability_max: number[];
    precipitation_sum: number[];
    windspeed_10m_max: number[];
    sunrise?: string[];
    sunset?: string[];
    uv_index_max?: number[];
  };
  alerts: { type: string; title: string; description: string }[];
  advice: { category?: string; text: string }[];
}

interface Place {
  name: string;
  district: string;
  state: string;
  lat: number;
  lon: number;
  label: string;
}

type Target = { lat: number; lon: number } | null;

const CONDITION_STYLE = (code: number): { bg: string; tag: string } => {
  if (code <= 1) return { bg: '#FEF3C7', tag: 'Good sunshine for field work' };
  if (code <= 3) return { bg: '#E5E7EB', tag: 'Mild sun, comfortable for field work' };
  if (code <= 48) return { bg: '#E5E7EB', tag: 'Low visibility in the morning' };
  if (code <= 57) return { bg: '#DBEAFE', tag: 'Damp leaves — delay foliar spray' };
  if (code <= 67 || (code >= 80 && code <= 82)) return { bg: '#BFDBFE', tag: 'Rain active — avoid spraying' };
  if (code <= 77 || (code >= 85 && code <= 86)) return { bg: '#E0E7FF', tag: 'Cold precipitation — protect crops' };
  return { bg: '#EDE9FE', tag: 'Lightning risk — stay out of open fields' };
};

const ADVICE_ICON: Record<string, string> = {
  Irrigation: '💧',
  Spraying: '🚿',
  Heat: '🌡️',
  Harvest: '🌾',
};

export default function Weather() {
  const [activeTab, setActiveTab] = useState<'overview' | 'forecast' | 'advisory'>('overview');
  const [weatherData, setWeatherData] = useState<WeatherResponse | null>(null);
  const [target, setTarget] = useState<Target>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showLocationModal, setShowLocationModal] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [searchDistrict, setSearchDistrict] = useState('');
  const [places, setPlaces] = useState<Place[]>([]);
  const [searching, setSearching] = useState(false);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // target null → server resolves the farmer's registered district.
  // On error the backend's message is shown via apiError and any stale
  // data is cleared — no stale-data fallback, same as the website.
  const fetchWeather = useCallback(async (next: Target) => {
    try {
      setLoading(true);
      setError('');
      const res = await API.get<WeatherResponse>('/weather', {
        params: next ? { latitude: next.lat, longitude: next.lon } : {},
      });
      setWeatherData(res.data);
      setTarget(res.data.coords);
    } catch (err) {
      setWeatherData(null);
      setError(apiError(err, 'Could not load weather'));
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    (async () => {
      const pos = await getPosition(6000);
      fetchWeather(pos);
    })();
  }, [fetchWeather]);

  // Debounced place search (any town or district in India)
  useEffect(() => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    const q = searchDistrict.trim();
    if (q.length < 2) {
      setPlaces([]);
      return;
    }
    setSearching(true);
    searchTimer.current = setTimeout(async () => {
      try {
        const res = await API.get<Place[]>('/weather/search', { params: { q } });
        setPlaces(res.data);
      } catch {
        setPlaces([]);
      } finally {
        setSearching(false);
      }
    }, 350);
    return () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
    };
  }, [searchDistrict]);

  const handleManualRefresh = () => {
    setIsRefreshing(true);
    fetchWeather(target);
  };

  const closeModal = () => {
    setShowLocationModal(false);
    setSearchDistrict('');
  };

  const handleSelectPlace = (place: Place) => {
    closeModal();
    fetchWeather({ lat: place.lat, lon: place.lon });
  };

  const handleUseGPS = async () => {
    closeModal();
    setLoading(true);
    const pos = await getPosition(10000);
    if (!pos) {
      setLoading(false);
      setError('Location permission is blocked. Allow location access in your device settings or search for your district.');
      return;
    }
    fetchWeather(pos);
  };

  const handleUseProfile = () => {
    closeModal();
    fetchWeather(null);
  };

  const daily = weatherData?.daily;
  const code = weatherData?.current?.weathercode ?? 1;
  const currentCondition = { ...weatherInfo(code), ...CONDITION_STYLE(code) };
  const currentTemp = Math.round(weatherData?.current?.temperature ?? 0);
  const feelsLike = weatherData?.current?.apparentTemperature;
  const currentWind = Math.round(weatherData?.current?.windspeed ?? 0);
  const currentHumidity = Math.round(weatherData?.current?.humidity ?? 0);
  const currentRainProb = Math.round(daily?.precipitation_probability_max?.[0] ?? 0);
  const maxTempToday = Math.round(daily?.temperature_2m_max?.[0] ?? currentTemp);
  const minTempToday = Math.round(daily?.temperature_2m_min?.[0] ?? currentTemp);
  const uvToday = daily?.uv_index_max?.[0];
  const rainNext3 = Math.max(0, ...(daily?.precipitation_probability_max?.slice(0, 3) ?? [0]));
  const lastUpdated = weatherData
    ? new Date(weatherData.fetchedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
    : '';

  // Farming feasibility evaluation
  const sprayingSafe = currentWind < 18 && currentRainProb < 40;
  const irrigationNeeded = rainNext3 < 40;
  const harvestFavorable = rainNext3 < 25;
  const tillageFavorable = currentRainProb < 60;

  const dayLabel = (dateStr: string, idx: number) =>
    idx === 0 ? 'Today' : idx === 1 ? 'Tomorrow' : new Date(dateStr).toLocaleDateString('en-IN', { weekday: 'short' });

  const todayStr = new Date().toLocaleDateString('en-IN', { weekday: 'short', month: 'short', day: 'numeric' });

  if (loading && !weatherData) return <Loading text="Fetching live weather…" />;

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.scrollContent}>
      <PageHeader
        title="Weather & Farm Advisory"
        subtitle="AGRI-METEOROLOGY SUITE"
        actions={(
          <Pressable onPress={handleManualRefresh} style={s.refreshBtn} accessibilityLabel="Refresh live weather">
            <Text style={s.refreshBtnText}>{isRefreshing ? '…' : '🔄'}</Text>
          </Pressable>
        )}
      />

      <Pressable onPress={() => setShowLocationModal(true)} style={[styles.card, s.locationBar]}>
        <Text style={s.pin}>📍</Text>
        <View style={s.locInfo}>
          <Text style={s.locName}>{weatherData?.location || (loading ? 'Detecting location…' : 'Choose a location')}</Text>
          {lastUpdated ? (
            <Text style={styles.mutedText}>
              {weatherData?.locationSource === 'profile' ? 'Your registered district' : 'Live location'} · Updated {lastUpdated}
            </Text>
          ) : null}
        </View>
        <Text style={styles.linkText}>Change ▾</Text>
      </Pressable>

      {loading && weatherData ? (
        <View style={styles.infoBox}><Text style={styles.infoText}>Fetching live weather…</Text></View>
      ) : null}

      {error ? <ErrorCard message={error} onRetry={() => fetchWeather(target)} /> : null}

      {weatherData ? (
        <>
          <View style={[styles.card, { backgroundColor: currentCondition.bg }]}>
            <View style={s.heroTop}>
              <View style={s.condRow}>
                <Text style={s.condIcon}>{currentCondition.icon}</Text>
                <View>
                  <Text style={s.condText}>{currentCondition.text}</Text>
                  <Text style={styles.mutedText}>{todayStr}</Text>
                </View>
              </View>
              <Text style={s.highLow}>↑ {maxTempToday}° / ↓ {minTempToday}°</Text>
            </View>
            <View style={s.tempRow}>
              <Text style={s.tempNum}>{currentTemp}°C</Text>
              <Text style={s.suitChip}>
                {sprayingSafe && harvestFavorable ? '✅' : 'ℹ️'} {feelsLike !== undefined ? `Feels like ${Math.round(feelsLike)}° · ` : ''}{currentCondition.tag}
              </Text>
            </View>
            <View style={s.metricsGrid}>
              <View style={s.metric}>
                <Text style={s.metricIcon}>💧</Text>
                <Text style={styles.mutedText}>Humidity</Text>
                <Text style={s.metricVal}>{currentHumidity}%</Text>
                <Text style={[s.metricTag, { color: currentHumidity > 70 ? colors.amber : colors.greenMid }]}>{currentHumidity > 70 ? 'High' : 'Optimal'}</Text>
              </View>
              <View style={s.metric}>
                <Text style={s.metricIcon}>💨</Text>
                <Text style={styles.mutedText}>Wind Speed</Text>
                <Text style={s.metricVal}>{currentWind} km/h</Text>
                <Text style={[s.metricTag, { color: currentWind > 18 ? colors.amber : colors.greenMid }]}>{currentWind > 18 ? 'Drift Alert' : 'Gentle'}</Text>
              </View>
              <View style={s.metric}>
                <Text style={s.metricIcon}>🌧️</Text>
                <Text style={styles.mutedText}>Rain Chance</Text>
                <Text style={s.metricVal}>{currentRainProb}%</Text>
                <Text style={[s.metricTag, { color: currentRainProb > 40 ? colors.amber : colors.greenMid }]}>{currentRainProb > 40 ? 'Rain Likely' : 'Dry Sky'}</Text>
              </View>
              <View style={s.metric}>
                <Text style={s.metricIcon}>🌡️</Text>
                <Text style={styles.mutedText}>Daily Range</Text>
                <Text style={s.metricVal}>{maxTempToday}° / {minTempToday}°</Text>
                <Text style={[s.metricTag, { color: colors.blue }]}>Spread {maxTempToday - minTempToday}°C</Text>
              </View>
            </View>
          </View>

          <View style={s.tabs}>
            {([
              { key: 'overview' as const, icon: '🚜', label: 'Farm Operations' },
              { key: 'forecast' as const, icon: '📅', label: '7-Day Forecast' },
              { key: 'advisory' as const, icon: '🌾', label: 'Crop Advisory' },
            ]).map((tab) => (
              <Pressable key={tab.key} onPress={() => setActiveTab(tab.key)} style={[s.tab, activeTab === tab.key && s.tabActive]}>
                <Text style={[s.tabText, activeTab === tab.key && s.tabTextActive]}>{tab.icon} {tab.label}</Text>
              </Pressable>
            ))}
          </View>

          {activeTab === 'overview' ? (
            <>
              <View style={styles.card}>
                <View style={s.secHead}>
                  <Text style={s.secTitle}>🌱 Field Operation Feasibility</Text>
                  <Text style={s.liveBadge}>Live Index</Text>
                </View>
                <Text style={styles.mutedText}>Real-time agricultural action index based on atmospheric parameters</Text>

                <View style={s.opBlock}>
                  <View style={s.opHead}>
                    <Text style={s.opTitle}>🚿 Chemical &amp; Foliar Spraying</Text>
                    <Text style={[s.opTag, { color: sprayingSafe ? colors.greenMid : colors.amber }]}>{sprayingSafe ? 'Safe Window' : 'Exercise Caution'}</Text>
                  </View>
                  <Text style={styles.mutedText}>Wind: {currentWind} km/h (Limit: 18) • Rain: {currentRainProb}% (Limit: 40%)</Text>
                  <Text style={s.opDesc}>
                    {sprayingSafe
                      ? 'Wind velocity is well within safe thresholds with negligible wash-off probability. Ideal for pesticide, fungicide, and micronutrient foliar application.'
                      : 'Wind drift or precipitation risk detected. Postpone chemical applications to prevent chemical loss and off-target drift.'}
                  </Text>
                </View>

                <View style={s.opBlock}>
                  <View style={s.opHead}>
                    <Text style={s.opTitle}>💧 Soil Irrigation</Text>
                    <Text style={[s.opTag, { color: irrigationNeeded ? colors.blue : colors.amber }]}>{irrigationNeeded ? 'Hydrate Crop' : 'Withhold Water'}</Text>
                  </View>
                  <Text style={styles.mutedText}>Rain (next 3 days): up to {rainNext3}% • Humidity: {currentHumidity}%</Text>
                  <Text style={s.opDesc}>
                    {irrigationNeeded
                      ? 'Dry conditions prevailing. Schedule drip or furrow irrigation during morning or twilight hours to reduce evaporation.'
                      : 'Natural rainfall anticipated. Delay artificial irrigation cycles to prevent waterlogging and root asphyxiation.'}
                  </Text>
                </View>

                <View style={s.opBlock}>
                  <View style={s.opHead}>
                    <Text style={s.opTitle}>🚜 Tillage &amp; Land Prep</Text>
                    <Text style={[s.opTag, { color: tillageFavorable ? colors.greenMid : colors.amber }]}>{tillageFavorable ? 'Favorable Window' : 'Restricted'}</Text>
                  </View>
                  <Text style={styles.mutedText}>Tractor movement feasibility: {tillageFavorable ? 'High' : 'Restricted'}</Text>
                  <Text style={s.opDesc}>
                    {tillageFavorable
                      ? 'Ground firmness and soil moisture are balanced for tractor tilling, bed formation, and weeding.'
                      : 'Excess moisture may lead to soil compaction and tractor wheel slippage. Allow topsoil to dry.'}
                  </Text>
                </View>

                <View style={s.opBlock}>
                  <View style={s.opHead}>
                    <Text style={s.opTitle}>🌾 Harvesting &amp; Threshing</Text>
                    <Text style={[s.opTag, { color: harvestFavorable ? colors.greenMid : colors.amber }]}>{harvestFavorable ? 'Recommended' : 'Wait for Clear Sky'}</Text>
                  </View>
                  <Text style={styles.mutedText}>Rain (next 3 days): up to {rainNext3}%{uvToday !== undefined ? ` • UV index ${Math.round(uvToday)}` : ''}</Text>
                  <Text style={s.opDesc}>
                    {harvestFavorable
                      ? 'Bright dry conditions provide an optimal window for swift grain harvesting, threshing, and sun-drying in open yards.'
                      : 'Possibility of dampness. Keep tarpaulins on standby to shield harvested produce from moisture.'}
                  </Text>
                </View>
              </View>

              <View style={styles.card}>
                <View style={s.secHead}>
                  <Text style={s.secTitle}>🌤️ 3-Day Outlook Summary</Text>
                  <Pressable onPress={() => setActiveTab('forecast')}><Text style={styles.linkText}>View Full 7-Day →</Text></Pressable>
                </View>
                <Text style={styles.mutedText}>Short-term weather projection for planning farm activities</Text>
                {weatherData.daily.time.slice(0, 3).map((dateStr, idx) => {
                  const rainChance = weatherData.daily.precipitation_probability_max[idx] ?? 0;
                  const maxT = Math.round(weatherData.daily.temperature_2m_max[idx]);
                  const minT = Math.round(weatherData.daily.temperature_2m_min[idx]);
                  const cond = weatherInfo(weatherData.daily.weathercode[idx]);
                  return (
                    <View key={dateStr} style={s.miniRow}>
                      <View style={s.miniDay}>
                        <Text style={s.miniDayName}>{dayLabel(dateStr, idx)}</Text>
                        <Text style={styles.mutedText}>{new Date(dateStr).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })}</Text>
                      </View>
                      <Text style={s.miniCond}>{cond.icon} {cond.text}</Text>
                      <Text style={s.miniRain}>💧 {rainChance}%</Text>
                      <Text style={s.miniTemp}>{maxT}° / {minT}°</Text>
                    </View>
                  );
                })}
              </View>
            </>
          ) : null}

          {activeTab === 'forecast' ? (
            <View style={styles.card}>
              <View style={s.secHead}>
                <Text style={s.secTitle}>📅 7-Day Agricultural Forecast</Text>
                <Text style={s.liveBadge}>Weekly Model</Text>
              </View>
              <Text style={styles.mutedText}>Detailed day-by-day meteorological breakdown for crop planning</Text>
              {weatherData.daily.time.slice(0, 7).map((dateStr, idx) => {
                const isToday = idx === 0;
                const rainP = weatherData.daily.precipitation_probability_max[idx] ?? 0;
                const rainMm = weatherData.daily.precipitation_sum[idx] ?? 0;
                const maxT = Math.round(weatherData.daily.temperature_2m_max[idx]);
                const minT = Math.round(weatherData.daily.temperature_2m_min[idx]);
                const windSpeedDay = Math.round(weatherData.daily.windspeed_10m_max[idx]);
                const condInfo = weatherInfo(weatherData.daily.weathercode[idx]);
                return (
                  <View key={dateStr} style={[s.fcCard, isToday && s.fcToday]}>
                    <View style={s.fcHead}>
                      <View>
                        <Text style={s.fcDay}>{dayLabel(dateStr, idx)}{isToday ? ' · Current' : ''}</Text>
                        <Text style={styles.mutedText}>{new Date(dateStr).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })}</Text>
                      </View>
                      <Text style={s.fcCond}>{condInfo.icon} {condInfo.text}</Text>
                    </View>
                    <Text style={styles.label}>Rain Risk</Text>
                    <View style={s.barTrack}>
                      <View style={[s.barFill, { width: `${Math.min(Math.max(rainP, 6), 100)}%` }]} />
                    </View>
                    <Text style={s.fcVal}>💧 {rainP}%{rainMm > 0 ? ` · ${rainMm} mm` : ''}</Text>
                    <View style={s.fcGrid}>
                      <View style={s.fcCell}>
                        <Text style={styles.mutedText}>Wind Velocity</Text>
                        <Text style={s.fcVal}>💨 {windSpeedDay} km/h</Text>
                        <Text style={styles.mutedText}>{windSpeedDay < 18 ? 'Safe for Spray' : 'High Breeze'}</Text>
                      </View>
                      <View style={s.fcCell}>
                        <Text style={styles.mutedText}>Temperature</Text>
                        <Text style={s.fcVal}>{maxT}°C / {minT}°C</Text>
                        <Text style={styles.mutedText}>Spread {maxT - minT}°C</Text>
                      </View>
                    </View>
                  </View>
                );
              })}
            </View>
          ) : null}

          {activeTab === 'advisory' ? (
            <>
              {weatherData.alerts && weatherData.alerts.length > 0 ? (
                <View style={styles.card}>
                  <Text style={s.secTitle}>⚠️ Active Weather Alerts</Text>
                  <Text style={styles.mutedText}>Critical warnings affecting agricultural safety and equipment</Text>
                  {weatherData.alerts.map((alert, i) => (
                    <View key={i} style={[styles.errorBox, s.alertBox]}>
                      <Text style={s.alertIcon}>{alert.type === 'warning' ? '🚨' : '📢'}</Text>
                      <View style={s.alertBody}>
                        <Text style={s.alertTitle}>{alert.title}</Text>
                        <Text style={styles.errorText}>{alert.description}</Text>
                      </View>
                    </View>
                  ))}
                </View>
              ) : null}
              <View style={styles.card}>
                <Text style={s.secTitle}>🌿 Agronomist Field Recommendations</Text>
                <Text style={styles.mutedText}>Scientific agronomy best practices tailored for current weather</Text>
                {weatherData.advice?.map((adv, idx) => (
                  <View key={idx} style={s.guideRow}>
                    <Text style={s.guideIcon}>{ADVICE_ICON[adv.category || ''] || '🌱'}</Text>
                    <View style={s.guideBody}>
                      <Text style={s.guideTag}>{adv.category || `Advisory #${idx + 1}`}</Text>
                      <Text style={s.guideText}>{adv.text}</Text>
                    </View>
                  </View>
                ))}
                {weatherData.alerts.length === 0 ? (
                  <View style={s.guideRow}>
                    <Text style={s.guideIcon}>✅</Text>
                    <View style={s.guideBody}>
                      <Text style={s.guideTag}>No weather warnings</Text>
                      <Text style={s.guideText}>No heavy rain, strong wind, heat or frost expected in the next 3 days.</Text>
                    </View>
                  </View>
                ) : null}
              </View>
            </>
          ) : null}
        </>
      ) : null}

      <Modal visible={showLocationModal} animationType="slide" transparent onRequestClose={closeModal}>
        <View style={s.modalOverlay}>
          <View style={s.modalCard}>
            <View style={s.modalHead}>
              <View style={s.modalTitleWrap}>
                <Text style={s.modalTitle}>Choose location</Text>
                <Text style={styles.mutedText}>Get the forecast for your field or any district</Text>
              </View>
              <Pressable onPress={closeModal} style={s.closeBtn} accessibilityLabel="Close dialog">
                <Text style={s.closeBtnText}>✕</Text>
              </Pressable>
            </View>

            <Pressable onPress={handleUseGPS} style={styles.secondaryButton}>
              <Text style={styles.secondaryButtonText}>🧭 Use my current location — uses your device GPS</Text>
            </Pressable>
            <Pressable onPress={handleUseProfile} style={styles.secondaryButton}>
              <Text style={styles.secondaryButtonText}>🏡 My registered district — from your profile</Text>
            </Pressable>

            <View style={s.searchRow}>
              <Text style={s.searchIcon}>🔍</Text>
              <TextInput
                value={searchDistrict}
                onChangeText={setSearchDistrict}
                placeholder="Search any town or district (e.g. Karnal)"
                style={[styles.input, s.searchInput]}
                autoFocus
              />
              {searchDistrict ? (
                <Pressable onPress={() => setSearchDistrict('')}><Text style={s.clearBtn}>✕</Text></Pressable>
              ) : null}
            </View>

            {searching ? <Text style={[styles.mutedText, s.searchHint]}>Searching…</Text> : null}
            {!searching && places.map((place) => (
              <Pressable key={`${place.lat},${place.lon}`} onPress={() => handleSelectPlace(place)} style={s.placeRow}>
                <Text style={s.placePin}>📍</Text>
                <View>
                  <Text style={s.placeName}>{place.name}</Text>
                  <Text style={styles.mutedText}>{[place.district !== place.name ? place.district : '', place.state].filter(Boolean).join(', ')}</Text>
                </View>
              </Pressable>
            ))}
            {!searching && searchDistrict.trim().length >= 2 && places.length === 0 ? (
              <Text style={[styles.mutedText, s.searchHint]}>No places found for &quot;{searchDistrict}&quot;.</Text>
            ) : null}
            {searchDistrict.trim().length < 2 ? (
              <Text style={[styles.mutedText, s.searchHint]}>Type at least 2 letters to search.</Text>
            ) : null}
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  refreshBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.12)' },
  refreshBtnText: { color: '#fff', fontSize: 18 },
  locationBar: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  pin: { fontSize: 20 },
  locInfo: { flex: 1 },
  locName: { fontSize: 15, fontWeight: '700', color: colors.ink },
  heroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
  condRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  condIcon: { fontSize: 28 },
  condText: { fontSize: 16, fontWeight: '700', color: colors.ink },
  highLow: { fontSize: 13, fontWeight: '700', color: colors.inkSecondary },
  tempRow: { marginTop: 12 },
  tempNum: { fontSize: 44, fontWeight: '800', color: colors.ink },
  suitChip: { fontSize: 13, color: colors.inkSecondary, marginTop: 4, lineHeight: 18 },
  metricsGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginTop: 14 },
  metric: { width: '48%', backgroundColor: 'rgba(255,255,255,0.65)', borderRadius: 12, padding: 10, marginBottom: 8 },
  metricIcon: { fontSize: 18 },
  metricVal: { fontSize: 16, fontWeight: '800', color: colors.ink, marginTop: 2 },
  metricTag: { fontSize: 12, fontWeight: '700', marginTop: 2 },
  tabs: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  tab: { flex: 1, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingVertical: 10, alignItems: 'center', backgroundColor: colors.surface },
  tabActive: { backgroundColor: colors.greenDeep, borderColor: colors.greenDeep },
  tabText: { fontSize: 12, fontWeight: '600', color: colors.ink, textAlign: 'center' },
  tabTextActive: { color: '#fff' },
  secHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  secTitle: { fontSize: 16, fontWeight: '700', color: colors.ink, flex: 1 },
  liveBadge: { fontSize: 11, fontWeight: '700', color: colors.greenDeep, backgroundColor: colors.greenPale, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3, overflow: 'hidden' },
  opBlock: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12, marginTop: 12 },
  opHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
  opTitle: { fontSize: 15, fontWeight: '700', color: colors.ink, flex: 1 },
  opTag: { fontSize: 12, fontWeight: '700' },
  opDesc: { fontSize: 14, color: colors.inkSecondary, lineHeight: 20, marginTop: 6 },
  miniRow: { flexDirection: 'row', alignItems: 'center', gap: 8, borderTopWidth: 1, borderTopColor: colors.border, paddingVertical: 10, marginTop: 8 },
  miniDay: { width: 64 },
  miniDayName: { fontSize: 14, fontWeight: '700', color: colors.ink },
  miniCond: { flex: 1, fontSize: 13, color: colors.inkSecondary },
  miniRain: { fontSize: 13, color: colors.ink, width: 52 },
  miniTemp: { fontSize: 13, fontWeight: '700', color: colors.ink },
  fcCard: { backgroundColor: colors.greenBg, borderRadius: 12, padding: 12, marginTop: 10 },
  fcToday: { borderWidth: 1, borderColor: colors.greenMid },
  fcHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
  fcDay: { fontSize: 15, fontWeight: '700', color: colors.ink },
  fcCond: { fontSize: 13, color: colors.inkSecondary, textAlign: 'right', flexShrink: 1 },
  barTrack: { height: 10, backgroundColor: colors.border, borderRadius: 5, marginTop: 6, overflow: 'hidden' },
  barFill: { height: 10, borderRadius: 5, backgroundColor: colors.blue },
  fcVal: { fontSize: 14, fontWeight: '700', color: colors.ink, marginTop: 4 },
  fcGrid: { flexDirection: 'row', gap: 10, marginTop: 10 },
  fcCell: { flex: 1 },
  alertBox: { flexDirection: 'row', gap: 10, marginTop: 10 },
  alertIcon: { fontSize: 20 },
  alertBody: { flex: 1 },
  alertTitle: { fontSize: 14, fontWeight: '700', color: colors.ink },
  guideRow: { flexDirection: 'row', gap: 10, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12, marginTop: 12 },
  guideIcon: { fontSize: 22 },
  guideBody: { flex: 1 },
  guideTag: { fontSize: 12, fontWeight: '700', color: colors.greenDeep },
  guideText: { fontSize: 14, color: colors.inkSecondary, lineHeight: 20, marginTop: 2 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: colors.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16, maxHeight: '85%' },
  modalHead: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 12 },
  modalTitleWrap: { flex: 1 },
  modalTitle: { fontSize: 18, fontWeight: '800', color: colors.ink },
  closeBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.greenBg },
  closeBtnText: { fontSize: 16, fontWeight: '700', color: colors.ink },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  searchIcon: { fontSize: 18 },
  searchInput: { flex: 1 },
  clearBtn: { fontSize: 16, color: colors.muted, padding: 4 },
  placeRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: 1, borderTopColor: colors.border, paddingVertical: 12, marginTop: 4 },
  placePin: { fontSize: 18 },
  placeName: { fontSize: 15, fontWeight: '700', color: colors.ink },
  searchHint: { marginTop: 12, textAlign: 'center' },
});
