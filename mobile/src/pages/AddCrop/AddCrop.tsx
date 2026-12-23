import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import API, { apiError } from '../../services/api';
import { getPosition } from '../../utils/geo';
import { formatDate } from '../../utils/format';
import { colors } from '../../theme/colors';
import { styles } from '../../theme/styles';
import PageHeader from '../../components/PageHeader';
import Loading from '../../components/Loading';
import ErrorCard from '../../components/ErrorCard';
import EmptyState from '../../components/EmptyState';

/** Port of frontend/src/pages/add-crop/AddCrop.tsx. No picker library is in
 *  package.json, so selects are small Modal lists (same options as the website). */

interface Crop {
  _id: string;
  cropName: string;
  area: number;
  unit: string;
  currentStage: string;
  plantedDate: string;
  harvestedDate?: string;
  status: 'Active' | 'Completed';
  soilType?: string;
  nitrogen?: number;
  phosphorus?: number;
  potassium?: number;
}

interface CropRule {
  seasons: string[];
  temp: [number, number];
  soil: string[];
}

interface SeasonalResponse {
  season: string;
  crops: string[];
  otherCrops: string[];
  rules: Record<string, CropRule>;
}

const STAGES = ['Sowing', 'Germination', 'Vegetative', 'Flowering', 'Maturation'];
const SOILS = ['Loamy', 'Clay', 'Sandy', 'Black', 'Alluvial', 'Red'];
const OTHER = '__other__';

const today = () => new Date().toISOString().split('T')[0];

const emptyForm = () => ({
  cropName: '',
  customCropName: '',
  area: '',
  unit: 'Acres',
  plantedDate: today(),
  currentStage: 'Sowing',
  soilType: 'Loamy',
  temperature: '',
  nitrogen: '',
  phosphorus: '',
  potassium: '',
});

const daysSince = (date: string) => Math.max(0, Math.floor((Date.now() - new Date(date).getTime()) / 86400000));

/** YYYY-MM-DD, and a real calendar date. */
const isValidDate = (s: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00`);
  return !Number.isNaN(d.getTime()) && d.toISOString().split('T')[0] === s;
};

interface SelectOption { label: string; value: string }
interface SelectSection { title?: string; options: SelectOption[] }

/** Modal dropdown (no @react-native-picker/picker in package.json). */
function SelectField({ label, value, sections, placeholder, onChange, error }: {
  label?: string;
  value: string;
  sections: SelectSection[];
  placeholder?: string;
  onChange: (v: string) => void;
  error?: string;
}) {
  const [open, setOpen] = useState(false);
  const flat = sections.flatMap((sec) => sec.options);
  const selected = flat.find((o) => o.value === value);
  return (
    <View style={s.field}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <Pressable style={[styles.input, s.selectBox, error ? styles.inputError : null]} onPress={() => setOpen(true)}>
        <Text style={selected ? s.selectText : s.selectPlaceholder}>{selected ? selected.label : placeholder || 'Select'}</Text>
        <Text style={s.selectArrow}>▾</Text>
      </Pressable>
      {error ? <Text style={styles.fieldError}>{error}</Text> : null}
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={s.modalBackdrop} onPress={() => setOpen(false)}>
          <View style={s.modalCard}>
            {label ? <Text style={s.modalTitle}>{label}</Text> : null}
            <ScrollView style={s.modalList}>
              {sections.map((sec, i) => (
                <View key={i}>
                  {sec.title ? <Text style={s.sectionTitle}>{sec.title}</Text> : null}
                  {sec.options.map((o) => (
                    <Pressable
                      key={o.value}
                      style={s.optionRow}
                      onPress={() => { onChange(o.value); setOpen(false); }}
                    >
                      <Text style={[s.optionText, o.value === value && s.optionSelected]}>{o.label}</Text>
                      {o.value === value ? <Text style={s.optionCheck}>✓</Text> : null}
                    </Pressable>
                  ))}
                </View>
              ))}
            </ScrollView>
            <Pressable style={styles.secondaryButton} onPress={() => setOpen(false)}>
              <Text style={styles.secondaryButtonText}>Cancel</Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

export default function AddCrop() {
  const router = useRouter();
  const [crops, setCrops] = useState<Crop[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [seasonal, setSeasonal] = useState<SeasonalResponse | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [tempStatus, setTempStatus] = useState<'idle' | 'loading' | 'auto' | 'manual'>('idle');
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState<'Active' | 'Completed'>('Active');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const fetchCrops = useCallback(async () => {
    setLoading(true);
    try {
      const res = await API.get<Crop[]>('/crops/my');
      setCrops(res.data);
      setLoadError('');
      setShowForm((open) => open || res.data.length === 0);
    } catch (err) {
      setLoadError(apiError(err, 'Could not load your crops'));
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchTemperature = useCallback(async () => {
    setTempStatus('loading');
    const pos = await getPosition();
    try {
      const res = await API.get<{ current: { temperature: number } }>('/weather', {
        params: pos ? { latitude: pos.lat, longitude: pos.lon } : {},
      });
      setForm((prev) => ({ ...prev, temperature: String(Math.round(res.data.current.temperature)) }));
      setTempStatus('auto');
    } catch {
      setTempStatus('manual');
    }
  }, []);

  useEffect(() => {
    fetchCrops();
    API.get<SeasonalResponse>('/crops/seasonal')
      .then((r) => setSeasonal(r.data))
      .catch(() => setSeasonal(null));
    fetchTemperature();
  }, [fetchCrops, fetchTemperature]);
  // Refresh the list every time the tab is focused (website: useIonViewWillEnter).
  useFocusEffect(useCallback(() => { fetchCrops(); }, [fetchCrops]));

  const finalName = form.cropName === OTHER ? form.customCropName.trim() : form.cropName;

  // Live suitability preview using the same rules the server applies
  const suitability = useMemo(() => {
    const rule = seasonal?.rules?.[finalName];
    if (!rule || !seasonal) return null;
    const reasons: string[] = [];
    if (!rule.seasons.includes(seasonal.season)) reasons.push(`Usually a ${rule.seasons.join('/')} crop (now ${seasonal.season})`);
    const t = Number(form.temperature);
    if (form.temperature && (t < rule.temp[0] || t > rule.temp[1])) reasons.push(`Ideal temperature ${rule.temp[0]}–${rule.temp[1]}°C`);
    if (!rule.soil.includes(form.soilType)) reasons.push(`Prefers ${rule.soil.join(' / ')} soil`);
    return { ok: reasons.length === 0, reasons, rule };
  }, [seasonal, finalName, form.temperature, form.soilType]);

  const setField = (name: string, value: string) => {
    setForm((prev) => ({ ...prev, [name]: value }));
    if (name === 'temperature') setTempStatus('manual');
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: '' }));
  };

  const validate = () => {
    const next: Record<string, string> = {};
    if (!finalName) next.cropName = 'Choose a crop';
    if (!(Number(form.area) > 0)) next.area = 'Enter area greater than 0';
    if (!form.plantedDate) next.plantedDate = 'Pick the sowing date';
    else if (!isValidDate(form.plantedDate)) next.plantedDate = 'Use YYYY-MM-DD';
    if (form.temperature === '' || Number.isNaN(Number(form.temperature))) next.temperature = 'Enter temperature';
    (['nitrogen', 'phosphorus', 'potassium'] as const).forEach((k) => {
      if (form[k] === '' || Number(form[k]) < 0) next[k] = 'Required';
    });
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async () => {
    if (!validate()) return;
    try {
      setSaving(true);
      const res = await API.post<{ crop: Crop; warning?: { message: string; reasons: string[] } | null }>('/crops/add', {
        cropName: finalName,
        area: Number(form.area),
        unit: form.unit,
        plantedDate: form.plantedDate,
        currentStage: form.currentStage,
        soilType: form.soilType,
        temperature: Number(form.temperature),
        nitrogen: Number(form.nitrogen),
        phosphorus: Number(form.phosphorus),
        potassium: Number(form.potassium),
      });

      await fetchCrops();
      setForm((prev) => ({ ...emptyForm(), temperature: prev.temperature }));
      setShowForm(false);
      setTab('Active');

      const warning = res.data.warning?.reasons?.length
        ? `${finalName} added. Note: ${res.data.warning.reasons.join('; ')}\n\n`
        : '';
      Alert.alert(
        'Crop added 🌱',
        `${warning}Generate a calendar for ${res.data.crop.cropName} to get irrigation, fertilizer and harvest reminders.`,
        [
          { text: 'Later', style: 'cancel' },
          { text: 'Open Calendar', onPress: () => router.push(`/crop-calendar?crop=${res.data.crop._id}` as never) },
        ],
      );
    } catch (err) {
      Alert.alert('Could not save crop', apiError(err, 'Could not save crop'));
    } finally {
      setSaving(false);
    }
  };

  const updateStage = async (crop: Crop, stage: string) => {
    try {
      await API.put(`/crops/update/${crop._id}`, { currentStage: stage });
      setCrops((prev) => prev.map((c) => (c._id === crop._id ? { ...c, currentStage: stage } : c)));
    } catch (err) {
      Alert.alert('Could not update stage', apiError(err));
    }
  };

  const markHarvested = (crop: Crop) =>
    Alert.alert(`Harvest ${crop.cropName}?`, 'This moves the crop to your harvested list.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Mark harvested',
        onPress: async () => {
          try {
            await API.put(`/crops/complete/${crop._id}`);
            await fetchCrops();
          } catch (err) {
            Alert.alert('Could not mark harvested', apiError(err));
          }
        },
      },
    ]);

  const deleteCrop = (crop: Crop) =>
    Alert.alert(`Delete ${crop.cropName}?`, 'Its calendar and tasks will also be removed. This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await API.delete(`/crops/delete/${crop._id}`);
            setCrops((prev) => prev.filter((c) => c._id !== crop._id));
          } catch (err) {
            Alert.alert('Could not delete crop', apiError(err));
          }
        },
      },
    ]);

  const activeCrops = crops.filter((c) => c.status === 'Active');
  const completedCrops = crops.filter((c) => c.status === 'Completed');
  const totalAcres = activeCrops.reduce((sum, c) => sum + (c.unit === 'Hectares' ? c.area * 2.471 : c.area), 0);
  const list = tab === 'Active' ? activeCrops : completedCrops;

  const cropSections: SelectSection[] = [
    ...(seasonal ? [{ title: `✓ Recommended for ${seasonal.season}`, options: seasonal.crops.map((c) => ({ label: c, value: c })) }] : []),
    ...(seasonal ? [{ title: 'Other crops', options: seasonal.otherCrops.map((c) => ({ label: c, value: c })) }] : []),
    { options: [{ label: 'Other (type name)…', value: OTHER }] },
  ];

  if (loading && crops.length === 0) return <Loading text="Loading your crops…" />;

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.scrollContent}>
      <PageHeader
        title="My Crops"
        subtitle={seasonal ? `${seasonal.season} season · ${activeCrops.length} growing` : 'Manage your fields'}
        backTo={false}
        actions={!showForm ? (
          <Pressable onPress={() => setShowForm(true)} style={s.headerBtn}>
            <Text style={s.headerBtnText}>+ Add crop</Text>
          </Pressable>
        ) : undefined}
      />

      <View style={s.stats}>
        <View style={s.stat}><Text style={s.statVal}>{activeCrops.length}</Text><Text style={s.statLbl}>Growing now</Text></View>
        <View style={s.stat}><Text style={s.statVal}>{totalAcres ? totalAcres.toFixed(1) : 0}</Text><Text style={s.statLbl}>Acres under crop</Text></View>
        <View style={s.stat}><Text style={s.statVal}>{completedCrops.length}</Text><Text style={s.statLbl}>Harvested</Text></View>
      </View>

      {loadError ? <ErrorCard message={loadError} onRetry={fetchCrops} /> : null}

      {showForm ? (
        <View style={styles.card}>
          <View style={s.cardHead}>
            <View style={s.cardHeadText}>
              <Text style={styles.title}>🌱 Add a new crop</Text>
              <Text style={styles.subtitle}>Details power your calendar, fertilizer and yield plans</Text>
            </View>
            {crops.length > 0 ? (
              <Pressable onPress={() => setShowForm(false)} accessibilityLabel="Close form" style={s.closeBtn}>
                <Text style={s.closeBtnText}>✕</Text>
              </Pressable>
            ) : null}
          </View>

          <SelectField
            label="Crop *"
            value={form.cropName}
            sections={cropSections}
            placeholder="Select crop"
            onChange={(v) => setField('cropName', v)}
            error={errors.cropName}
          />

          {form.cropName === OTHER ? (
            <View style={s.field}>
              <Text style={styles.label}>Crop name *</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. Chilli"
                value={form.customCropName}
                onChangeText={(v) => setField('customCropName', v)}
                autoCapitalize="words"
              />
            </View>
          ) : null}

          {suitability ? (
            <View style={[suitability.ok ? styles.successBox : styles.infoBox, suitability.ok ? null : s.warnBox]}>
              <Text style={suitability.ok ? styles.successText : styles.infoText}>
                {suitability.ok ? '✅ ' : '⚠️ '}
                {suitability.ok
                  ? `${finalName} suits the current season, temperature and soil.`
                  : `${finalName} may not be ideal: ${suitability.reasons.join('; ')}. You can still add it.`}
              </Text>
            </View>
          ) : null}

          <View style={s.row}>
            <View style={[s.field, s.half]}>
              <Text style={styles.label}>Area *</Text>
              <TextInput
                style={[styles.input, errors.area ? styles.inputError : null]}
                placeholder="2"
                value={form.area}
                onChangeText={(v) => setField('area', v)}
                keyboardType="decimal-pad"
              />
              {errors.area ? <Text style={styles.fieldError}>{errors.area}</Text> : null}
            </View>
            <View style={[s.field, s.half]}>
              <Text style={styles.label}>Unit</Text>
              <SelectField
                value={form.unit}
                sections={[{ options: [{ label: 'Acres', value: 'Acres' }, { label: 'Hectares', value: 'Hectares' }] }]}
                onChange={(v) => setField('unit', v)}
              />
            </View>
          </View>

          <View style={s.field}>
            <Text style={styles.label}>Sowing date *</Text>
            <TextInput
              style={[styles.input, errors.plantedDate ? styles.inputError : null]}
              placeholder="YYYY-MM-DD"
              value={form.plantedDate}
              onChangeText={(v) => setField('plantedDate', v)}
            />
            <Text style={styles.mutedText}>No date picker is bundled yet — type the date as YYYY-MM-DD.</Text>
            {errors.plantedDate ? <Text style={styles.fieldError}>{errors.plantedDate}</Text> : null}
          </View>

          <View style={s.row}>
            <View style={[s.field, s.half]}>
              <SelectField
                label="Soil type *"
                value={form.soilType}
                sections={[{ options: SOILS.map((soil) => ({ label: soil, value: soil })) }]}
                onChange={(v) => setField('soilType', v)}
              />
            </View>
            <View style={[s.field, s.half]}>
              <SelectField
                label="Current stage"
                value={form.currentStage}
                sections={[{ options: STAGES.map((stage) => ({ label: stage, value: stage })) }]}
                onChange={(v) => setField('currentStage', v)}
              />
            </View>
          </View>

          <View style={s.field}>
            <Text style={styles.label}>Field temperature (°C) *</Text>
            <View style={s.tempRow}>
              <TextInput
                style={[styles.input, s.tempInput, errors.temperature ? styles.inputError : null]}
                placeholder={tempStatus === 'loading' ? 'Detecting…' : 'e.g. 28'}
                value={form.temperature}
                onChangeText={(v) => setField('temperature', v)}
                keyboardType="decimal-pad"
              />
              <Pressable style={[styles.secondaryButton, s.liveBtn]} onPress={fetchTemperature} disabled={tempStatus === 'loading'}>
                <Text style={styles.secondaryButtonText}>{tempStatus === 'loading' ? '…' : '📍 Live'}</Text>
              </Pressable>
            </View>
            <Text style={styles.mutedText}>
              {tempStatus === 'auto'
                ? 'Filled from live weather at your location — edit if needed'
                : tempStatus === 'manual'
                  ? 'Enter the current field temperature'
                  : 'Detecting your local temperature…'}
            </Text>
            {errors.temperature ? <Text style={styles.fieldError}>{errors.temperature}</Text> : null}
          </View>

          <Text style={styles.label}>Soil nutrients (kg/ha) *</Text>
          <View style={s.row3}>
            {([
              ['nitrogen', 'N', 'Nitrogen'],
              ['phosphorus', 'P', 'Phosphorus'],
              ['potassium', 'K', 'Potassium'],
            ] as const).map(([name, sym, label]) => (
              <View key={name} style={[s.field, s.third]}>
                <View style={[s.npk, errors[name] ? styles.inputError : null]}>
                  <Text style={s.npkSym}>{sym}</Text>
                  <TextInput
                    style={s.npkInput}
                    placeholder={label}
                    value={form[name]}
                    onChangeText={(v) => setField(name, v)}
                    keyboardType="number-pad"
                  />
                </View>
                {errors[name] ? <Text style={styles.fieldError}>{errors[name]}</Text> : null}
              </View>
            ))}
          </View>
          <Text style={styles.mutedText}>Use values from your Soil Health Card. Typical ranges: N 40–120, P 20–60, K 20–80.</Text>

          <Pressable style={[styles.primaryButton, saving ? styles.primaryButtonDisabled : null]} onPress={handleSubmit} disabled={saving}>
            <Text style={styles.primaryButtonText}>{saving ? 'Saving…' : 'Save crop'}</Text>
          </Pressable>
        </View>
      ) : null}

      <View style={s.tabs}>
        <Pressable style={[s.tab, tab === 'Active' && s.tabActive]} onPress={() => setTab('Active')}>
          <Text style={[s.tabText, tab === 'Active' && s.tabTextActive]}>Growing ({activeCrops.length})</Text>
        </Pressable>
        <Pressable style={[s.tab, tab === 'Completed' && s.tabActive]} onPress={() => setTab('Completed')}>
          <Text style={[s.tabText, tab === 'Completed' && s.tabTextActive]}>Harvested ({completedCrops.length})</Text>
        </Pressable>
      </View>

      {loading ? null : list.length === 0 ? (
        <View style={styles.card}>
          <EmptyState
            icon={tab === 'Active' ? '🌱' : '🌾'}
            text={tab === 'Active'
              ? 'No crops growing yet. Add the crops in your fields to unlock schedules, fertilizer plans and yield forecasts.'
              : 'Nothing harvested yet. Crops you mark as harvested will appear here.'}
          />
          {tab === 'Active' && !showForm ? (
            <Pressable style={styles.primaryButton} onPress={() => setShowForm(true)}>
              <Text style={styles.primaryButtonText}>+ Add your first crop</Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        list.map((crop) => {
          const stageIdx = STAGES.indexOf(crop.currentStage);
          return (
            <View key={crop._id} style={styles.card}>
              <View style={s.cropHead}>
                <View style={s.avatar}><Text style={s.avatarText}>{crop.cropName.charAt(0)}</Text></View>
                <View style={s.cropInfo}>
                  <Text style={s.cropName}>{crop.cropName}</Text>
                  <Text style={styles.mutedText}>{crop.area} {crop.unit}{crop.soilType ? ` · ${crop.soilType} soil` : ''}</Text>
                </View>
                {crop.status === 'Active'
                  ? <Text style={[s.badge, s.badgeGreen]}>Day {daysSince(crop.plantedDate)}</Text>
                  : <Text style={[s.badge, s.badgeAmber]}>Harvested</Text>}
              </View>

              {crop.status === 'Active' ? (
                <View style={s.stageBlock}>
                  <View style={s.stageTrack}>
                    {STAGES.map((stage, i) => (
                      <View key={stage} style={[s.stageDot, i <= stageIdx && s.stageDotDone]} />
                    ))}
                  </View>
                  <SelectField
                    value={crop.currentStage}
                    sections={[{ options: STAGES.map((stage) => ({ label: stage, value: stage })) }]}
                    onChange={(v) => updateStage(crop, v)}
                  />
                </View>
              ) : null}

              <View style={s.dates}>
                <View><Text style={s.dateLabel}>Sown</Text><Text style={s.dateVal}>{formatDate(crop.plantedDate)}</Text></View>
                {crop.status === 'Completed' ? (
                  <View><Text style={s.dateLabel}>Harvested</Text><Text style={s.dateVal}>{formatDate(crop.harvestedDate)}</Text></View>
                ) : null}
                <View><Text style={s.dateLabel}>N · P · K</Text><Text style={s.dateVal}>{crop.nitrogen ?? '–'} · {crop.phosphorus ?? '–'} · {crop.potassium ?? '–'}</Text></View>
              </View>

              <View style={s.actions}>
                {crop.status === 'Active' ? (
                  <>
                    <Pressable style={[styles.secondaryButton, s.actionBtn]} onPress={() => router.push(`/crop-calendar?crop=${crop._id}` as never)}>
                      <Text style={styles.secondaryButtonText}>📅 Calendar</Text>
                    </Pressable>
                    <Pressable style={[styles.secondaryButton, s.actionBtn]} onPress={() => router.push(`/fertilizer?crop=${crop._id}` as never)}>
                      <Text style={styles.secondaryButtonText}>🧪 Fertilizer</Text>
                    </Pressable>
                    <Pressable style={[styles.secondaryButton, s.actionBtn]} onPress={() => markHarvested(crop)}>
                      <Text style={styles.secondaryButtonText}>🌾 Harvested</Text>
                    </Pressable>
                  </>
                ) : null}
                <Pressable onPress={() => deleteCrop(crop)} accessibilityLabel={`Delete ${crop.cropName}`} style={s.deleteBtn}>
                  <Text style={s.deleteBtnText}>🗑</Text>
                </Pressable>
              </View>
            </View>
          );
        })
      )}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  field: { marginBottom: 12 },
  half: { flex: 1 },
  third: { flex: 1 },
  row: { flexDirection: 'row', gap: 12 },
  row3: { flexDirection: 'row', gap: 8 },
  headerBtn: { backgroundColor: 'rgba(255,255,255,0.16)', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  headerBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  stats: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  stat: { flex: 1, backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 12, alignItems: 'center' },
  statVal: { fontSize: 20, fontWeight: '800', color: colors.ink },
  statLbl: { fontSize: 12, color: colors.muted, marginTop: 2, textAlign: 'center' },
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 12 },
  cardHeadText: { flex: 1 },
  closeBtn: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  closeBtnText: { fontSize: 18, color: colors.muted },
  selectBox: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  selectText: { fontSize: 16, color: colors.ink },
  selectPlaceholder: { fontSize: 16, color: colors.muted },
  selectArrow: { fontSize: 16, color: colors.muted },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 24 },
  modalCard: { backgroundColor: colors.surface, borderRadius: 16, padding: 16, maxHeight: '70%' },
  modalTitle: { fontSize: 17, fontWeight: '700', color: colors.ink, marginBottom: 8 },
  modalList: { marginBottom: 8 },
  sectionTitle: { fontSize: 13, fontWeight: '700', color: colors.greenMid, marginTop: 10, marginBottom: 4 },
  optionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border },
  optionText: { fontSize: 16, color: colors.ink },
  optionSelected: { fontWeight: '700', color: colors.greenDeep },
  optionCheck: { fontSize: 16, color: colors.greenMid, fontWeight: '700' },
  warnBox: { backgroundColor: colors.warnBg, borderRadius: 10, padding: 12, marginBottom: 12 },
  tempRow: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  tempInput: { flex: 1 },
  liveBtn: { marginTop: 0, paddingHorizontal: 14 },
  npk: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: 10 },
  npkSym: { fontSize: 16, fontWeight: '800', color: colors.greenDeep, marginRight: 6 },
  npkInput: { flex: 1, paddingVertical: 12, fontSize: 16, color: colors.ink },
  tabs: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  tab: { flex: 1, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingVertical: 11, alignItems: 'center' },
  tabActive: { backgroundColor: colors.greenDeep, borderColor: colors.greenDeep },
  tabText: { fontSize: 14, fontWeight: '700', color: colors.inkSecondary },
  tabTextActive: { color: '#fff' },
  cropHead: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.greenPale, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 20, fontWeight: '800', color: colors.greenDeep },
  cropInfo: { flex: 1 },
  cropName: { fontSize: 17, fontWeight: '700', color: colors.ink },
  badge: { fontSize: 12, fontWeight: '700', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4, overflow: 'hidden' },
  badgeGreen: { backgroundColor: colors.greenPale, color: colors.greenDeep },
  badgeAmber: { backgroundColor: colors.amberBg, color: colors.amber },
  stageBlock: { marginBottom: 10 },
  stageTrack: { flexDirection: 'row', gap: 6, marginBottom: 8 },
  stageDot: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.border },
  stageDotDone: { backgroundColor: colors.greenMid },
  dates: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.border },
  dateLabel: { fontSize: 12, color: colors.muted },
  dateVal: { fontSize: 14, fontWeight: '600', color: colors.ink, marginTop: 2 },
  actions: { flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 8, flexWrap: 'wrap' },
  actionBtn: { marginTop: 0, paddingHorizontal: 12, flex: 1 },
  deleteBtn: { width: 40, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  deleteBtnText: { fontSize: 20 },
});
