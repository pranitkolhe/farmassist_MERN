import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import API, { apiError } from '../../services/api';
import { colors } from '../../theme/colors';
import { styles } from '../../theme/styles';
import PageHeader from '../../components/PageHeader';
import Loading from '../../components/Loading';
import ErrorCard from '../../components/ErrorCard';
import EmptyState from '../../components/EmptyState';

interface MyCrop {
  id: string;
  cropName: string;
  stage: string;
  nitrogen: number;
  phosphorus: number;
  potassium: number;
  acres: number;
}

interface Product {
  name: string;
  grade: string;
  purpose: string;
  perAcreKg: number;
  totalKg: number;
  applyNowKg: number;
  bags: number;
  cost: number;
}

interface Amendment {
  name: string;
  perAcreKg: number;
  totalKg: number;
  note: string;
}

type Level = 'low' | 'optimal' | 'high';

interface Plan {
  crop: string;
  stage: string;
  stageLabel: string;
  acres: number;
  ideal: { N: number; P: number; K: number; pH: number };
  actual: { N: number; P: number; K: number; pH: number };
  deficits: { N: number; P: number; K: number; pH: number };
  status: { N: Level; P: Level; K: Level; pH: string };
  products: Product[];
  amendments: Amendment[];
  organic: { name: string; perAcreKg: number; totalKg: number; note: string };
  timing: string;
  totalCost: number;
  advice: string[];
  mlRecommendation?: string;
}

const POPULAR_CROPS = [
  { name: 'Wheat', icon: '🌾' },
  { name: 'Rice', icon: '🍚' },
  { name: 'Cotton', icon: '☁️' },
  { name: 'Sugarcane', icon: '🎋' },
  { name: 'Soybean', icon: '🌱' },
  { name: 'Tomato', icon: '🍅' },
  { name: 'Potato', icon: '🥔' },
  { name: 'Onion', icon: '🧅' },
];

const STAGES = [
  { value: 'Basal', label: '1. Sowing / Basal', short: 'Sowing / Basal' },
  { value: 'Vegetative', label: '2. Vegetative growth', short: 'Vegetative' },
  { value: 'Flowering', label: '3. Flowering', short: 'Flowering' },
  { value: 'Reproductive', label: '4. Grain / fruit filling', short: 'Grain filling' },
  { value: 'Maturity', label: '5. Ripening', short: 'Ripening' },
];

// Crop stage stored on My Crops → fertilizer application stage
const CROP_STAGE_TO_FERT: Record<string, string> = {
  Sowing: 'Basal',
  Germination: 'Basal',
  Vegetative: 'Vegetative',
  Flowering: 'Flowering',
  Maturation: 'Maturity',
};

const STATUS_UI: Record<string, { label: string; color: string }> = {
  low: { label: 'Low', color: colors.error },
  optimal: { label: 'Good', color: colors.greenMid },
  high: { label: 'High', color: colors.amber },
  acidic: { label: 'Acidic', color: colors.amber },
  'slightly acidic': { label: 'Slightly acidic', color: colors.amber },
  alkaline: { label: 'Alkaline', color: colors.amber },
  'strongly alkaline': { label: 'Strongly alkaline', color: colors.error },
};

const NUTRIENTS = [
  { key: 'N' as const, sym: 'N', name: 'Nitrogen', role: 'Leaves & growth', bar: '#16A34A' },
  { key: 'P' as const, sym: 'P', name: 'Phosphorus', role: 'Roots & flowers', bar: '#2563EB' },
  { key: 'K' as const, sym: 'K', name: 'Potassium', role: 'Strength & grain', bar: '#CA8A04' },
];

const inr = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN');

export default function Fertilizer() {
  const params = useLocalSearchParams();
  const wantedCrop = typeof params.crop === 'string' ? params.crop : undefined;

  const [crops, setCrops] = useState<string[]>(POPULAR_CROPS.map((c) => c.name));
  const [myCrops, setMyCrops] = useState<MyCrop[]>([]);
  const [selectedCrop, setSelectedCrop] = useState('Wheat');
  const [selectedMyCrop, setSelectedMyCrop] = useState<string | null>(null);
  const [selectedStage, setSelectedStage] = useState('Vegetative');
  const [acres, setAcres] = useState('1');
  const [n, setN] = useState('50');
  const [p, setP] = useState('40');
  const [k, setK] = useState('40');
  const [ph, setPh] = useState('6.5');

  const [plan, setPlan] = useState<Plan | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingCrops, setLoadingCrops] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<'All' | 'Chemical' | 'Organic'>('All');

  const calculate = async (overrides: Partial<{ crop: string; stage: string; n: string; p: string; k: string; ph: string; acres: string }> = {}) => {
    const v = { crop: selectedCrop, stage: selectedStage, n, p, k, ph, acres, ...overrides };
    try {
      setLoading(true);
      setError('');
      const res = await API.post<Plan>('/fertilizers/recommend', {
        crop: v.crop,
        stage: v.stage,
        actual_n: Number(v.n),
        actual_p: Number(v.p),
        actual_k: Number(v.k),
        actual_ph: Number(v.ph),
        acres: Number(v.acres) || 1,
      });
      setPlan(res.data);
    } catch (err) {
      setError(apiError(err, 'Could not calculate the fertilizer plan'));
    } finally {
      setLoading(false);
    }
  };

  const applyMyCrop = (c: MyCrop) => {
    const vals = {
      crop: c.cropName,
      stage: CROP_STAGE_TO_FERT[c.stage] || 'Vegetative',
      n: String(c.nitrogen ?? 50),
      p: String(c.phosphorus ?? 40),
      k: String(c.potassium ?? 40),
      acres: String(c.acres || 1),
    };
    setSelectedMyCrop(c.id);
    setSelectedCrop(vals.crop);
    setSelectedStage(vals.stage);
    setN(vals.n);
    setP(vals.p);
    setK(vals.k);
    setAcres(vals.acres);
    calculate(vals);
  };

  useEffect(() => {
    (async () => {
      let mine: MyCrop[] = [];
      try {
        const res = await API.get<{ crops: string[]; myCrops: MyCrop[] }>('/fertilizers/crops');
        setCrops(res.data.crops);
        mine = res.data.myCrops;
        setMyCrops(mine);
      } catch {
        // keep defaults
      } finally {
        setLoadingCrops(false);
      }
      const target = mine.find((c) => c.id === wantedCrop) || mine[0];
      if (target) applyMyCrop(target);
      else calculate();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pickCrop = (crop: string) => {
    setSelectedCrop(crop);
    setSelectedMyCrop(null);
    calculate({ crop });
  };

  const values = { N: Number(n) || 0, P: Number(p) || 0, K: Number(k) || 0 };
  const phVal = Number(ph) || 0;

  const cropOptions = [...new Set([selectedCrop, ...crops, ...POPULAR_CROPS.map((c) => c.name)])];
  const cropIcon = (name: string) => POPULAR_CROPS.find((c) => c.name === name)?.icon || '🌱';

  const chemicalCount = (plan?.products.length || 0) + (plan?.amendments.length || 0);
  const totalCards = chemicalCount + (plan ? 1 : 0);
  const showChemical = filter === 'All' || filter === 'Chemical';
  const showOrganic = filter === 'All' || filter === 'Organic';

  if (loadingCrops && !plan) return <Loading text="Loading fertilizer calculator…" />;

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.scrollContent}>
      <PageHeader title="Fertilizer Calculator" subtitle="Soil-test based dose" />

      <View style={s.hero}>
        <Text style={s.heroTag}>🌱 SOIL-TEST BASED DOSE</Text>
        <Text style={s.heroTitle}>Fertilizer plan for {selectedCrop}</Text>
        <Text style={s.heroDesc}>Exact quantities of DAP, Urea and MOP calculated from your soil test and the crop&apos;s nutrient needs.</Text>
        <View style={s.heroPills}>
          <View style={s.heroPill}>
            <Text style={s.heroPillVal}>{STAGES.find((st) => st.value === selectedStage)?.short || selectedStage}</Text>
            <Text style={s.heroPillLbl}>Growth stage</Text>
          </View>
          <View style={s.heroPill}>
            <Text style={s.heroPillVal}>{plan ? inr(plan.totalCost) : '—'}</Text>
            <Text style={s.heroPillLbl}>Est. fertilizer cost</Text>
          </View>
        </View>
      </View>

      {myCrops.length > 0 ? (
        <View style={styles.card}>
          <Text style={styles.label}>★ Your crops</Text>
          <Text style={styles.mutedText}>Uses the soil values saved with each crop</Text>
          <View style={s.chips}>
            {myCrops.map((c) => (
              <Pressable key={c.id} onPress={() => applyMyCrop(c)} style={[s.chip, selectedMyCrop === c.id && s.chipActive]}>
                <Text style={[s.chipText, selectedMyCrop === c.id && s.chipTextActive]}>🌱 {c.cropName} · {c.acres} ac</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      <View style={styles.card}>
        <Text style={styles.label}>1 · Crop, stage &amp; area</Text>
        <Text style={styles.mutedText}>Which crop and how much land?</Text>
        <Text style={[styles.label, s.fieldLbl]}>Crop</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.chipScroll}>
          <View style={s.chips}>
            {cropOptions.map((c) => (
              <Pressable key={c} onPress={() => pickCrop(c)} style={[s.chip, selectedCrop === c && !selectedMyCrop && s.chipActive]}>
                <Text style={[s.chipText, selectedCrop === c && !selectedMyCrop && s.chipTextActive]}>{cropIcon(c)} {c}</Text>
              </Pressable>
            ))}
          </View>
        </ScrollView>

        <Text style={[styles.label, s.fieldLbl]}>Growth stage</Text>
        <View style={s.chips}>
          {STAGES.map((st) => (
            <Pressable key={st.value} onPress={() => setSelectedStage(st.value)} style={[s.chip, selectedStage === st.value && s.chipActive]}>
              <Text style={[s.chipText, selectedStage === st.value && s.chipTextActive]}>{st.short}</Text>
            </Pressable>
          ))}
        </View>

        <Text style={[styles.label, s.fieldLbl]}>Area (acres)</Text>
        <TextInput value={acres} onChangeText={setAcres} keyboardType="decimal-pad" style={styles.input} placeholder="1" />

        <Text style={[styles.label, s.fieldLbl]}>2 · Soil test values</Text>
        <Text style={styles.mutedText}>From your Soil Health Card (kg/ha)</Text>
        <View style={s.pods}>
          {NUTRIENTS.map((nu) => {
            const value = nu.key === 'N' ? n : nu.key === 'P' ? p : k;
            const setter = nu.key === 'N' ? setN : nu.key === 'P' ? setP : setK;
            const st = plan ? STATUS_UI[plan.status[nu.key]] : null;
            return (
              <View key={nu.key} style={[styles.card, s.pod]}>
                <Text style={s.podSym}>{nu.sym}</Text>
                <Text style={s.podName}>{nu.name}</Text>
                <Text style={styles.mutedText}>{nu.role}</Text>
                <View style={s.podInputRow}>
                  <TextInput value={value} onChangeText={setter} keyboardType="decimal-pad" style={[styles.input, s.podInput]} aria-label={`${nu.name} in kg per hectare`} />
                  <Text style={styles.mutedText}>kg/ha</Text>
                </View>
                {st ? <Text style={[s.badge, { color: st.color }]}>{st.label}</Text> : null}
              </View>
            );
          })}
          <View style={[styles.card, s.pod]}>
            <Text style={s.podSym}>pH</Text>
            <Text style={s.podName}>Soil pH</Text>
            <Text style={styles.mutedText}>Acidity</Text>
            <View style={s.podInputRow}>
              <TextInput value={ph} onChangeText={setPh} keyboardType="decimal-pad" style={[styles.input, s.podInput]} aria-label="Soil pH value" />
              <Text style={styles.mutedText}>pH</Text>
            </View>
            {plan ? <Text style={[s.badge, { color: STATUS_UI[plan.status.pH]?.color || colors.muted }]}>{STATUS_UI[plan.status.pH]?.label || plan.status.pH}</Text> : null}
          </View>
        </View>

        {error ? <ErrorCard message={error} onRetry={() => calculate()} /> : null}

        <Pressable onPress={() => calculate()} disabled={loading} style={[styles.primaryButton, loading && styles.primaryButtonDisabled]}>
          <Text style={styles.primaryButtonText}>{loading ? 'Calculating…' : '🧮 Calculate fertilizer plan'}</Text>
        </Pressable>
      </View>

      {!plan && !loading ? (
        <EmptyState icon="🧪" text="No plan yet — pick a crop and tap Calculate to get your fertilizer plan." />
      ) : null}

      {plan ? (
        <>
          <View style={[styles.card, s.dashHead]}>
            <Text style={styles.title}>Plan for {plan.crop}</Text>
            <Text style={s.stagePill}>{plan.stageLabel} stage</Text>
          </View>

          <View style={s.tabs}>
            {(['All', 'Chemical', 'Organic'] as const).map((tab) => (
              <Pressable key={tab} onPress={() => setFilter(tab)} style={[s.tab, filter === tab && s.tabActive]}>
                <Text style={[s.tabText, filter === tab && s.tabTextActive]}>
                  {tab === 'All' ? `All (${totalCards})` : tab === 'Chemical' ? `Chemical (${chemicalCount})` : 'Organic (1)'}
                </Text>
              </Pressable>
            ))}
          </View>

          <View style={styles.card}>
            <Text style={s.cardTitle}>📊 Your soil vs {plan.crop}&apos;s needs</Text>
            <Text style={styles.mutedText}>Ideal levels for {plan.crop}: N {plan.ideal.N} · P {plan.ideal.P} · K {plan.ideal.K} kg/ha · pH {plan.ideal.pH}</Text>
            {NUTRIENTS.map((nu) => {
              const pct = Math.min(100, Math.round((values[nu.key] / Math.max(plan.ideal[nu.key], 1)) * 100));
              const st = STATUS_UI[plan.status[nu.key]];
              return (
                <View key={nu.key} style={s.barBlock}>
                  <View style={s.barMeta}>
                    <Text style={s.barName}>{nu.name}</Text>
                    <Text style={[s.barVal, { color: st.color }]}>{values[nu.key]} / {plan.ideal[nu.key]} kg/ha</Text>
                  </View>
                  <View style={s.barTrack}>
                    <View style={[s.barFill, { width: `${Math.max(pct, 4)}%`, backgroundColor: nu.bar }]} />
                  </View>
                  <Text style={styles.mutedText}>{plan.deficits[nu.key] > 0 ? `Short by ${plan.deficits[nu.key]} kg/ha` : 'Meets requirement'}</Text>
                </View>
              );
            })}
            <View style={s.barBlock}>
              <View style={s.barMeta}>
                <Text style={s.barName}>Soil pH</Text>
                <Text style={[s.barVal, { color: STATUS_UI[plan.status.pH]?.color || colors.muted }]}>{phVal} · {STATUS_UI[plan.status.pH]?.label}</Text>
              </View>
              <View style={s.barTrack}>
                <View style={[s.barFill, { width: `${Math.min(100, Math.max(4, ((phVal - 3) / 8) * 100))}%`, backgroundColor: colors.teal }]} />
              </View>
              <Text style={styles.mutedText}>Best range for most crops: 6.0 – 7.5</Text>
            </View>
          </View>

          {plan.advice.length > 0 ? (
            <View style={styles.card}>
              <Text style={s.cardTitle}>💡 What your soil test says</Text>
              {plan.advice.map((a, i) => (
                <Text key={i} style={s.adviceItem}>• {a}</Text>
              ))}
              <Text style={[s.adviceItem, s.timing]}><Text style={s.bold}>When to apply: </Text>{plan.timing}</Text>
            </View>
          ) : null}

          {plan.products.length === 0 && plan.amendments.length === 0 ? (
            <View style={styles.successBox}>
              <Text style={styles.successText}>✅ No chemical fertilizer is needed — your soil already meets {plan.crop}&apos;s requirement.</Text>
            </View>
          ) : null}

          {showChemical ? plan.products.map((prod) => (
            <View key={prod.name} style={styles.card}>
              <View style={s.resTop}>
                <Text style={s.typeBadge}>⚗️ {prod.grade}</Text>
                <Text style={styles.mutedText}>{prod.bags} bag{prod.bags > 1 ? 's' : ''} · ~{inr(prod.cost)}</Text>
              </View>
              <Text style={s.resName}>{prod.name}</Text>
              <Text style={styles.mutedText}>{prod.purpose}</Text>
              <View style={s.doseBox}>
                <Text style={styles.mutedText}>⚖️ Season total</Text>
                <Text style={s.doseVal}>{prod.perAcreKg} kg/acre · {prod.totalKg} kg for {plan.acres} acre{plan.acres !== 1 ? 's' : ''}</Text>
                <Text style={[styles.mutedText, s.doseLbl]}>📍 Apply now ({plan.stageLabel})</Text>
                <Text style={s.doseVal}>{prod.applyNowKg > 0 ? `${prod.applyNowKg} kg` : 'Not at this stage'}</Text>
              </View>
            </View>
          )) : null}

          {showChemical ? plan.amendments.map((a) => (
            <View key={a.name} style={styles.card}>
              <Text style={s.typeBadge}>🧱 Soil amendment</Text>
              <Text style={s.resName}>{a.name}</Text>
              <View style={s.doseBox}>
                <Text style={styles.mutedText}>⚖️ How much</Text>
                <Text style={s.doseVal}>{a.perAcreKg} kg/acre · {a.totalKg} kg total</Text>
              </View>
              <View style={styles.infoBox}>
                <Text style={styles.infoText}>⚠️ How to apply: {a.note}</Text>
              </View>
            </View>
          )) : null}

          {showOrganic ? (
            <View style={styles.card}>
              <Text style={s.typeBadge}>🌱 Organic</Text>
              <Text style={s.resName}>{plan.organic.name}</Text>
              <View style={s.doseBox}>
                <Text style={styles.mutedText}>⚖️ How much</Text>
                <Text style={s.doseVal}>{plan.organic.perAcreKg} kg/acre · {plan.organic.totalKg} kg total</Text>
              </View>
              <View style={styles.successBox}>
                <Text style={styles.successText}>💡 Why add organic matter: {plan.organic.note}</Text>
              </View>
            </View>
          ) : null}

          <View style={styles.card}>
            <Text style={s.cardTitle}>📖 3 rules for best results</Text>
            <Text style={styles.mutedText}>Save money and protect your yield</Text>
            <Text style={s.rule}><Text style={s.bold}>1. Split urea into 2–3 doses:</Text> a single heavy dose is lost as gas and can burn young roots.</Text>
            <Text style={s.rule}><Text style={s.bold}>2. Apply on moist soil:</Text> irrigate lightly after spreading so nutrients reach the roots.</Text>
            <Text style={s.rule}><Text style={s.bold}>3. Re-test every 2–3 years:</Text> your Soil Health Card values change as you add fertilizer and compost.</Text>
          </View>
        </>
      ) : null}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  hero: { backgroundColor: colors.greenDeep, borderRadius: 16, padding: 18, marginBottom: 12 },
  heroTag: { color: '#DCFCE7', fontSize: 12, fontWeight: '700' },
  heroTitle: { color: '#fff', fontSize: 22, fontWeight: '800', marginTop: 8, lineHeight: 28 },
  heroDesc: { color: '#DCFCE7', fontSize: 14, lineHeight: 20, marginTop: 6 },
  heroPills: { flexDirection: 'row', gap: 10, marginTop: 14 },
  heroPill: { flex: 1, backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: 12, padding: 12 },
  heroPillVal: { color: '#fff', fontSize: 16, fontWeight: '800' },
  heroPillLbl: { color: '#DCFCE7', fontSize: 11, marginTop: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  chipScroll: { marginHorizontal: -4 },
  chip: { borderWidth: 1, borderColor: colors.border, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: colors.surface },
  chipActive: { backgroundColor: colors.greenMid, borderColor: colors.greenMid },
  chipText: { fontSize: 14, color: colors.ink },
  chipTextActive: { color: '#fff', fontWeight: '700' },
  fieldLbl: { marginTop: 14 },
  pods: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginTop: 8 },
  pod: { width: '48%', marginBottom: 0 },
  podSym: { fontSize: 18, fontWeight: '800', color: colors.greenDeep },
  podName: { fontSize: 14, fontWeight: '700', color: colors.ink, marginTop: 4 },
  podInputRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  podInput: { flex: 1 },
  badge: { fontSize: 13, fontWeight: '700', marginTop: 8 },
  dashHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  stagePill: { backgroundColor: colors.greenPale, color: colors.greenDeep, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4, fontSize: 12, fontWeight: '700', overflow: 'hidden' },
  tabs: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  tab: { flex: 1, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingVertical: 10, alignItems: 'center', backgroundColor: colors.surface },
  tabActive: { backgroundColor: colors.greenDeep, borderColor: colors.greenDeep },
  tabText: { fontSize: 14, fontWeight: '600', color: colors.ink },
  tabTextActive: { color: '#fff' },
  cardTitle: { fontSize: 16, fontWeight: '700', color: colors.ink, marginBottom: 6 },
  barBlock: { marginTop: 12 },
  barMeta: { flexDirection: 'row', justifyContent: 'space-between' },
  barName: { fontSize: 14, fontWeight: '600', color: colors.ink },
  barVal: { fontSize: 13, fontWeight: '700' },
  barTrack: { height: 10, backgroundColor: colors.border, borderRadius: 5, marginTop: 6, overflow: 'hidden' },
  barFill: { height: 10, borderRadius: 5 },
  adviceItem: { fontSize: 14, color: colors.inkSecondary, lineHeight: 20, marginTop: 4 },
  timing: { marginTop: 10 },
  bold: { fontWeight: '700', color: colors.ink },
  resTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  typeBadge: { fontSize: 13, fontWeight: '700', color: colors.greenDeep, backgroundColor: colors.greenPale, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4, overflow: 'hidden' },
  resName: { fontSize: 17, fontWeight: '800', color: colors.ink, marginTop: 8 },
  doseBox: { backgroundColor: colors.greenBg, borderRadius: 10, padding: 12, marginTop: 10 },
  doseLbl: { marginTop: 10 },
  doseVal: { fontSize: 14, fontWeight: '600', color: colors.ink, marginTop: 2 },
  rule: { fontSize: 14, color: colors.inkSecondary, lineHeight: 20, marginTop: 8 },
});
