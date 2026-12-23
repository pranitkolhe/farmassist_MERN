import { useCallback, useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Calendar } from 'react-native-calendars';
import API, { apiError } from '../../services/api';
import { formatDate, relativeDay } from '../../utils/format';
import { colors } from '../../theme/colors';
import { styles } from '../../theme/styles';
import PageHeader from '../../components/PageHeader';
import Loading from '../../components/Loading';
import ErrorCard from '../../components/ErrorCard';
import EmptyState from '../../components/EmptyState';

/** Port of frontend/src/pages/CropCalendar/CropCalendar.tsx.
 *  The website uses react-big-calendar (web-only) — here the month view is
 *  react-native-calendars (already in package.json) with a task list below it. */

interface Crop { _id: string; cropName: string; plantedDate: string; status: string; currentStage?: string }
interface CalendarData {
  cropName: string; season: string; sowingPeriod: string;
  irrigationFrequencyDays: number; pestCheckAfterDays: number;
  harvestAfterDays: number;
  fertilizerSchedule: { stage: string; daysAfterSowing: number }[];
}
interface Activity {
  _id: string; activityType: string; stage: string;
  scheduledDate: string; status: string;
}

const ACTIVITY_META: Record<string, { color: string; bg: string; icon: string; label: string }> = {
  fertilizer: { color: '#D97706', bg: '#FEF3C7', icon: '🌿', label: 'Fertilizer' },
  irrigation: { color: '#2563EB', bg: '#DBEAFE', icon: '💧', label: 'Irrigation' },
  pest_check: { color: '#DC2626', bg: '#FEE2E2', icon: '🐛', label: 'Pest Check' },
  harvest: { color: '#16A34A', bg: '#DCFCE7', icon: '🌾', label: 'Harvest' },
};

const dateKey = (d: string) => d.split('T')[0];
const todayKey = () => new Date().toISOString().split('T')[0];
const isOverdue = (a: Activity) => a.status !== 'completed' && dateKey(a.scheduledDate) < todayKey();

/** YYYY-MM-DD, and a real calendar date. */
const isValidDate = (s: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00`);
  return !Number.isNaN(d.getTime()) && d.toISOString().split('T')[0] === s;
};

export default function CropCalendar() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const wantedCrop = typeof params.crop === 'string' ? params.crop : undefined;

  const [crops, setCrops] = useState<Crop[]>([]);
  const [selectedCropId, setSelectedCropId] = useState('');
  const [calendarData, setCalendarData] = useState<CalendarData | null>(null);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [sowingDate, setSowingDate] = useState('');
  const [currentMonth, setCurrentMonth] = useState(todayKey());
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [feedback, setFeedback] = useState<{ msg: string; ok: boolean } | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const loadCalendar = useCallback(async (cropName: string) => {
    try {
      const encoded = encodeURIComponent((cropName || '').trim());
      const r = await API.get<CalendarData>(`/crop-calendar/${encoded}`);
      setCalendarData(r.data);
    } catch {
      setCalendarData(null);
    }
  }, []);

  const loadActivities = useCallback(async (cropId: string, jumpToNext = false) => {
    try {
      const r = await API.get<Activity[]>(`/crop-calendar/schedule/${cropId}`);
      const data: Activity[] = r.data;
      setActivities(data);
      if (jumpToNext && data.length > 0) {
        // Open the calendar on the month of the next pending task
        const next = data.find((a) => a.status !== 'completed') || data[0];
        const key = dateKey(next.scheduledDate);
        setCurrentMonth(key);
        setSelectedDay(key);
      }
    } catch {
      setActivities([]);
    }
  }, []);

  const selectCrop = useCallback((crop: Crop | undefined) => {
    if (!crop) return;
    setSelectedCropId(crop._id);
    setActivities([]);
    setCalendarData(null);
    setFeedback(null);
    setSelectedDay(null);
    loadCalendar(crop.cropName);
    loadActivities(crop._id, true);
    setSowingDate(crop.plantedDate?.split('T')[0] || '');
  }, [loadCalendar, loadActivities]);

  const loadCrops = useCallback(async () => {
    setLoading(true);
    try {
      const r = await API.get<Crop[]>('/crops/my');
      const active = r.data.filter((c) => c.status === 'Active');
      setCrops(active);
      setLoadError('');
      // Deep link from My Crops (?crop=id), otherwise the first active crop
      selectCrop(active.find((c) => c._id === wantedCrop) || active[0]);
    } catch (err) {
      setLoadError(apiError(err, 'Could not load your crops'));
    } finally {
      setLoading(false);
    }
  }, [selectCrop, wantedCrop]);

  useEffect(() => { loadCrops(); }, [loadCrops]);

  // If the screen is already open and a new ?crop= id arrives, switch to it.
  useEffect(() => {
    if (wantedCrop && crops.length > 0 && wantedCrop !== selectedCropId) {
      const crop = crops.find((c) => c._id === wantedCrop);
      if (crop) selectCrop(crop);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantedCrop, crops]);

  // Refresh tasks every time the screen is focused (website: useIonViewWillEnter).
  useFocusEffect(useCallback(() => {
    if (selectedCropId) loadActivities(selectedCropId);
  }, [selectedCropId, loadActivities]));

  const generateSchedule = async () => {
    if (!sowingDate || !isValidDate(sowingDate)) {
      setFeedback({ msg: 'Please enter a valid sowing date (YYYY-MM-DD) first.', ok: false });
      return;
    }
    const isRegenerating = activities.length > 0;
    setGenerating(true);
    setFeedback(null);
    try {
      await API.post(`/crop-calendar/generate/${selectedCropId}`, { sowingDate });
      await loadActivities(selectedCropId, true);
      setFeedback({
        msg: isRegenerating
          ? 'Schedule regenerated! Completed tasks have been preserved.'
          : 'Schedule generated successfully!',
        ok: true,
      });
    } catch (err) {
      setFeedback({ msg: apiError(err, 'Failed to generate schedule. Please try again.'), ok: false });
    } finally {
      setGenerating(false);
    }
  };

  const completeActivity = async (activityId: string) => {
    try {
      await API.post(`/crop-calendar/complete/${activityId}`);
      await loadActivities(selectedCropId);
    } catch (err) {
      setFeedback({ msg: apiError(err, 'Could not update the task'), ok: false });
    }
  };

  const pending = activities.filter((a) => a.status !== 'completed').length;
  const overdue = activities.filter(isOverdue).length;
  const completed = activities.filter((a) => a.status === 'completed').length;
  const selectedCrop = crops.find((c) => c._id === selectedCropId);

  const harvestEst = calendarData && sowingDate && isValidDate(sowingDate)
    ? new Date(new Date(`${sowingDate}T00:00:00`).getTime() + calendarData.harvestAfterDays * 86400000)
    : null;

  // Month-view dots: one dot per activity (grey once done), selected day highlighted.
  const markedDates = useMemo(() => {
    const m: Record<string, { selected?: boolean; selectedColor?: string; dots?: { key: string; color: string }[] }> = {};
    for (const a of activities) {
      const key = dateKey(a.scheduledDate);
      const meta = ACTIVITY_META[a.activityType] || ACTIVITY_META.harvest;
      const done = a.status === 'completed';
      if (!m[key]) m[key] = { dots: [] };
      m[key].dots!.push({ key: a._id, color: done ? '#9CA3AF' : meta.color });
    }
    if (selectedDay) {
      m[selectedDay] = { ...(m[selectedDay] || {}), selected: true, selectedColor: colors.greenMid };
    }
    return m;
  }, [activities, selectedDay]);

  // Task list below the calendar, grouped by date. Tapping a day filters to it.
  const groups = useMemo(() => {
    const list = (selectedDay ? activities.filter((a) => dateKey(a.scheduledDate) === selectedDay) : [...activities])
      .sort((a, b) => new Date(a.scheduledDate).getTime() - new Date(b.scheduledDate).getTime());
    const out: { date: string; items: Activity[] }[] = [];
    for (const a of list) {
      const k = dateKey(a.scheduledDate);
      const last = out[out.length - 1];
      if (last && last.date === k) last.items.push(a);
      else out.push({ date: k, items: [a] });
    }
    return out;
  }, [activities, selectedDay]);

  const [pickerOpen, setPickerOpen] = useState(false);

  if (loading && crops.length === 0) return <Loading text="Loading your calendar…" />;

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.scrollContent}>
      <PageHeader
        title="Crop Calendar"
        subtitle={activities.length > 0
          ? `${pending} task${pending !== 1 ? 's' : ''} pending${overdue ? ` · ${overdue} overdue` : ''}`
          : 'Sowing, irrigation & harvest schedule'}
      />

      {loadError ? <ErrorCard message={loadError} onRetry={loadCrops} /> : null}

      {/* Hero */}
      <View style={s.hero}>
        <Text style={s.heroTitle}>{selectedCrop ? `${selectedCrop.cropName} Schedule` : 'Your Personalized Crop Calendar'}</Text>
        <Text style={s.heroSub}>
          {selectedCrop && calendarData
            ? `${calendarData.season} season · Sow ${calendarData.sowingPeriod} · Harvest in ${calendarData.harvestAfterDays} days`
            : 'Select a crop to generate your personalized sowing, irrigation and harvest schedule'}
        </Text>
        {selectedCrop ? (
          <Pressable onPress={() => router.push('/yeild-prediction' as never)}>
            <Text style={s.heroLink}>📈 View Synchronized Yield Forecast →</Text>
          </Pressable>
        ) : null}
        {activities.length > 0 ? (
          <View style={s.heroStats}>
            <View style={s.hstat}><Text style={s.hstatN}>{activities.length}</Text><Text style={s.hstatL}>Total tasks</Text></View>
            <View style={s.hstat}><Text style={[s.hstatN, s.hstatYellow]}>{pending}</Text><Text style={s.hstatL}>Pending</Text></View>
            <View style={s.hstat}><Text style={[s.hstatN, overdue ? s.hstatRed : s.hstatWhite]}>{overdue}</Text><Text style={s.hstatL}>Overdue</Text></View>
            <View style={s.hstat}><Text style={[s.hstatN, s.hstatGreen]}>{completed}</Text><Text style={s.hstatL}>Completed</Text></View>
          </View>
        ) : null}
      </View>

      {/* Crop selector */}
      <View style={styles.card}>
        <Text style={styles.label}>Select Crop</Text>
        {crops.length === 0 ? (
          <View style={s.centerBox}>
            <EmptyState icon="🌱" text="No active crops. Add a crop to get started." />
            <Pressable style={styles.primaryButton} onPress={() => router.push('/(tabs)/add-crop' as never)}>
              <Text style={styles.primaryButtonText}>+ Add Crop</Text>
            </Pressable>
          </View>
        ) : (
          <Pressable style={[styles.input, s.selectBox]} onPress={() => setPickerOpen(true)}>
            <Text style={s.selectText}>{selectedCrop ? selectedCrop.cropName : 'Choose a crop…'}</Text>
            <Text style={s.selectArrow}>▾</Text>
          </Pressable>
        )}
        <Modal visible={pickerOpen} transparent animationType="fade" onRequestClose={() => setPickerOpen(false)}>
          <Pressable style={s.modalBackdrop} onPress={() => setPickerOpen(false)}>
            <View style={s.modalCard}>
              <Text style={s.modalTitle}>Select Crop</Text>
              <ScrollView style={s.modalList}>
                {crops.map((c) => (
                  <Pressable key={c._id} style={s.optionRow} onPress={() => { selectCrop(c); setPickerOpen(false); }}>
                    <Text style={[s.optionText, c._id === selectedCropId && s.optionSelected]}>{c.cropName}</Text>
                    {c._id === selectedCropId ? <Text style={s.optionCheck}>✓</Text> : null}
                  </Pressable>
                ))}
              </ScrollView>
              <Pressable style={styles.secondaryButton} onPress={() => setPickerOpen(false)}>
                <Text style={styles.secondaryButtonText}>Cancel</Text>
              </Pressable>
            </View>
          </Pressable>
        </Modal>
      </View>

      {/* Ideal schedule */}
      {calendarData ? (
        <View style={styles.card}>
          <Text style={styles.title}>Ideal Schedule</Text>
          <View style={s.infoRow}><Text style={s.infoIcon}>🌱</Text><View style={s.infoBody}><Text style={s.infoLabel}>Sowing Period</Text><Text style={s.infoVal}>{calendarData.sowingPeriod}</Text></View></View>
          <View style={s.infoRow}><Text style={s.infoIcon}>💧</Text><View style={s.infoBody}><Text style={s.infoLabel}>Irrigation</Text><Text style={s.infoVal}>Every {calendarData.irrigationFrequencyDays} days</Text></View></View>
          <View style={s.infoRow}><Text style={s.infoIcon}>🐛</Text><View style={s.infoBody}><Text style={s.infoLabel}>First Pest Check</Text><Text style={s.infoVal}>Day {calendarData.pestCheckAfterDays}</Text></View></View>
          <View style={s.infoRow}><Text style={s.infoIcon}>🌿</Text><View style={s.infoBody}><Text style={s.infoLabel}>Fertilizer Applications</Text>{calendarData.fertilizerSchedule.map((f, i) => (<Text key={i} style={s.infoVal}>{f.stage} — Day {f.daysAfterSowing}</Text>))}</View></View>
          <View style={[s.infoRow, s.infoRowLast]}><Text style={s.infoIcon}>🌾</Text><View style={s.infoBody}><Text style={s.infoLabel}>Expected Harvest</Text><Text style={s.infoVal}>{calendarData.harvestAfterDays} days</Text>{harvestEst ? <Text style={s.infoEst}>{formatDate(harvestEst)}</Text> : null}</View></View>
        </View>
      ) : null}

      {/* Generate / regenerate */}
      {selectedCropId ? (
        <View style={styles.card}>
          <Text style={styles.title}>{activities.length > 0 ? 'Regenerate / Update Schedule' : 'Generate Schedule'}</Text>
          <Text style={[styles.label, s.fieldLabel]}>Actual Sowing Date</Text>
          <TextInput
            style={styles.input}
            placeholder="YYYY-MM-DD"
            value={sowingDate}
            onChangeText={setSowingDate}
          />
          <Text style={styles.mutedText}>No date picker is bundled yet — type the date as YYYY-MM-DD.</Text>
          <Pressable
            style={[styles.primaryButton, generating ? styles.primaryButtonDisabled : null]}
            onPress={generateSchedule}
            disabled={generating}
          >
            <Text style={styles.primaryButtonText}>{generating ? 'Generating…' : activities.length > 0 ? '🔄 Regenerate & Sync Schedule' : 'Generate My Schedule'}</Text>
          </Pressable>
          {feedback ? (
            <View style={feedback.ok ? styles.successBox : styles.errorBox}>
              <Text style={feedback.ok ? styles.successText : styles.errorText}>{feedback.ok ? '✓ ' : '✕ '}{feedback.msg}</Text>
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Legend */}
      {activities.length > 0 ? (
        <View style={styles.card}>
          <Text style={styles.title}>Activity Types</Text>
          {Object.entries(ACTIVITY_META).map(([key, meta]) => (
            <View key={key} style={s.legendRow}>
              <View style={[s.legendDot, { backgroundColor: meta.color }]} />
              <Text style={s.legendIcon}>{meta.icon}</Text>
              <Text style={s.legendName}>{meta.label}</Text>
            </View>
          ))}
        </View>
      ) : null}

      {/* Month view + task list */}
      {!selectedCropId ? (
        <View style={styles.card}>
          <EmptyState icon="🗓️" text="Select a crop to begin. Choose one of your crops above to view its ideal farming schedule and generate a personalised activity calendar." />
        </View>
      ) : activities.length === 0 ? (
        <View style={styles.card}>
          <EmptyState
            icon="📋"
            text={calendarData
              ? `No schedule generated yet. Growth cycle for ${calendarData.cropName} is ${calendarData.harvestAfterDays} days. Enter your actual sowing date above and tap "Generate My Schedule".`
              : 'No schedule generated yet. Enter your actual sowing date above and tap "Generate My Schedule" to create your personalized activity plan.'}
          />
        </View>
      ) : (
        <>
          <View style={styles.card}>
            <Calendar
              current={currentMonth}
              markingType="multi-dot"
              markedDates={markedDates}
              onDayPress={(day) => setSelectedDay(day.dateString)}
              onMonthChange={(month) => setCurrentMonth(month.dateString)}
              theme={{
                selectedDayBackgroundColor: colors.greenMid,
                todayTextColor: colors.greenMid,
                arrowColor: colors.greenDeep,
                selectedDayTextColor: '#fff',
              }}
            />
            <Text style={[styles.mutedText, s.calHint]}>Tip: tap a day to filter the task list below; tap a task to mark it done or undo it.</Text>
          </View>

          <View style={styles.card}>
            <View style={s.listHead}>
              <Text style={styles.title}>{selectedDay ? `Tasks · ${formatDate(selectedDay)}` : `Activity List (${activities.length})`}</Text>
              {selectedDay ? (
                <Pressable onPress={() => setSelectedDay(null)}><Text style={styles.linkText}>Show all ✕</Text></Pressable>
              ) : null}
            </View>
            {groups.length === 0 ? (
              <Text style={styles.mutedText}>No tasks on this day.</Text>
            ) : groups.map((g) => (
              <View key={g.date}>
                <Text style={s.groupDate}>{formatDate(g.date)} · {relativeDay(g.date)}</Text>
                {g.items.map((a) => {
                  const meta = ACTIVITY_META[a.activityType] || ACTIVITY_META.harvest;
                  const done = a.status === 'completed';
                  const late = isOverdue(a);
                  return (
                    <Pressable
                      key={a._id}
                      style={[s.taskRow, done && s.taskRowDone, late && s.taskRowLate]}
                      onPress={() => completeActivity(a._id)}
                    >
                      <View style={[s.taskIcon, { backgroundColor: meta.bg }]}><Text style={s.taskEmoji}>{meta.icon}</Text></View>
                      <View style={s.taskBody}>
                        <Text style={[s.taskName, { color: meta.color }, done && s.taskDone]}>{meta.label}{a.stage ? ` · ${a.stage}` : ''}</Text>
                        <Text style={styles.mutedText}>{formatDate(a.scheduledDate)}</Text>
                      </View>
                      <Text style={[s.taskBadge, done ? s.badgeDone : late ? s.badgeLate : s.badgePending]}>
                        {done ? 'Completed' : late ? 'Overdue' : 'Pending'}
                      </Text>
                      <Text style={s.taskAction}>{done ? '✓ Undo' : 'Mark done'}</Text>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>
        </>
      )}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  hero: { backgroundColor: colors.greenDeep, borderRadius: 16, padding: 18, marginBottom: 12 },
  heroTitle: { color: '#fff', fontSize: 20, fontWeight: '800' },
  heroSub: { color: '#DCFCE7', fontSize: 14, lineHeight: 20, marginTop: 6 },
  heroLink: { color: '#FDE68A', fontSize: 14, fontWeight: '700', marginTop: 10 },
  heroStats: { flexDirection: 'row', marginTop: 16, backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: 12, padding: 12 },
  hstat: { flex: 1, alignItems: 'center' },
  hstatN: { color: '#fff', fontSize: 18, fontWeight: '800' },
  hstatL: { color: '#DCFCE7', fontSize: 11, marginTop: 2 },
  hstatYellow: { color: '#FDE68A' },
  hstatRed: { color: '#FCA5A5' },
  hstatGreen: { color: '#BBF7D0' },
  hstatWhite: { color: '#fff' },
  centerBox: { alignItems: 'center' },
  selectBox: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  selectText: { fontSize: 16, color: colors.ink },
  selectArrow: { fontSize: 16, color: colors.muted },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 24 },
  modalCard: { backgroundColor: colors.surface, borderRadius: 16, padding: 16, maxHeight: '70%' },
  modalTitle: { fontSize: 17, fontWeight: '700', color: colors.ink, marginBottom: 8 },
  modalList: { marginBottom: 8 },
  optionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border },
  optionText: { fontSize: 16, color: colors.ink },
  optionSelected: { fontWeight: '700', color: colors.greenDeep },
  optionCheck: { fontSize: 16, color: colors.greenMid, fontWeight: '700' },
  infoRow: { flexDirection: 'row', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border },
  infoRowLast: { borderBottomWidth: 0 },
  infoIcon: { fontSize: 20 },
  infoBody: { flex: 1 },
  infoLabel: { fontSize: 12, color: colors.muted },
  infoVal: { fontSize: 14, fontWeight: '600', color: colors.ink, marginTop: 2 },
  infoEst: { fontSize: 13, color: colors.muted, marginTop: 2 },
  fieldLabel: { marginTop: 12 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
  legendDot: { width: 12, height: 12, borderRadius: 6 },
  legendIcon: { fontSize: 18 },
  legendName: { fontSize: 14, color: colors.inkSecondary },
  calHint: { marginTop: 8, textAlign: 'center' },
  listHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  groupDate: { fontSize: 13, fontWeight: '700', color: colors.greenDeep, marginTop: 12, marginBottom: 6 },
  taskRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.border },
  taskRowDone: { opacity: 0.6 },
  taskRowLate: { backgroundColor: '#FEF2F2' },
  taskIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  taskEmoji: { fontSize: 20 },
  taskBody: { flex: 1 },
  taskName: { fontSize: 14, fontWeight: '700' },
  taskDone: { textDecorationLine: 'line-through' },
  taskBadge: { fontSize: 11, fontWeight: '700', borderRadius: 8, paddingHorizontal: 7, paddingVertical: 3, overflow: 'hidden' },
  badgeDone: { backgroundColor: colors.greenPale, color: colors.greenDeep },
  badgeLate: { backgroundColor: colors.errorBg, color: colors.error },
  badgePending: { backgroundColor: colors.amberBg, color: colors.amber },
  taskAction: { fontSize: 12, fontWeight: '700', color: colors.greenMid },
});
