import { useCallback, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import API, { apiError } from '../../services/api';
import { colors } from '../../theme/colors';
import { styles } from '../../theme/styles';
import PageHeader from '../../components/PageHeader';
import Loading from '../../components/Loading';
import ErrorCard from '../../components/ErrorCard';

interface Crop {
  id: string;
  name: string;
  area: string;
  areaAcres?: number;
  status: 'Good' | 'Fair' | 'Poor' | 'Unknown';
  growthProgress: number;
  predictedYield: string;
  qualityScore: string;
  harvestDate: string;
  detailedAnalysis?: {
    soilHealth: number;
    waterStatus: number;
    pestRisk: string;
    weatherImpact: string;
    activityStats?: {
      total: number;
      completed: number;
      pending: number;
    };
    nextActivity?: {
      title: string;
      date: string;
      type: string;
    } | null;
    completedList?: string[];
    recommendations: string[];
    nutrients: {
      nitrogen: number;
      phosphorus: number;
      potassium: number;
    };
  };
}

const STATUS_COLOR: Record<string, string> = {
  good: colors.greenMid,
  fair: colors.amber,
  poor: colors.error,
  unknown: colors.muted,
};

export default function YieldPrediction() {
  const router = useRouter();
  const go = (url: string) => router.push(url as never);

  const [selectedCrop, setSelectedCrop] = useState<Crop | null>(null);
  const [showAnalysis, setShowAnalysis] = useState(false);
  const [crops, setCrops] = useState<Crop[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchYieldData = useCallback(async () => {
    try {
      setError('');
      const res = await API.get<{ crops: Crop[] }>('/yield-prediction/me');
      setCrops(res.data.crops || []);
    } catch (err) {
      setError(apiError(err, 'Could not load yield predictions'));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { fetchYieldData(); }, [fetchYieldData]));

  /* Summary calculations — exactly like the website: predictedYield is a
     string like "12.50 tons", so parseFloat gives the TOTAL yield, not per-acre. */
  const totalExpectedYield = crops.reduce((sum, crop) => {
    const yieldValue = parseFloat(crop.predictedYield);
    return sum + (isNaN(yieldValue) ? 0 : yieldValue);
  }, 0);

  const totalArea = crops.reduce((sum, crop) => sum + (crop.areaAcres ?? (parseFloat(crop.area) || 0)), 0);

  const activeCropsCount = crops.length;

  const handleViewAnalysis = (cropId: string) => {
    const crop = crops.find((c) => c.id === cropId);
    if (crop) {
      setSelectedCrop(crop);
      setShowAnalysis(true);
    }
  };

  const handleCloseAnalysis = () => {
    setShowAnalysis(false);
    setSelectedCrop(null);
  };

  if (loading && crops.length === 0) return <Loading text="Analyzing farm parameters & calculating yield predictions…" />;

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.scrollContent}>
      <PageHeader title="Yield Prediction & Monitoring" subtitle="Expected harvest for your active crops" />

      {error ? <ErrorCard message={error} onRetry={fetchYieldData} /> : null}

      {!error ? (
        <>
          <View style={s.summaryRow}>
            <View style={[styles.card, s.summaryCard]}>
              <Text style={s.summaryIcon}>📈</Text>
              <Text style={styles.mutedText}>Total Expected Yield</Text>
              <Text style={s.summaryVal}>{totalExpectedYield.toFixed(1)} tons</Text>
              <Text style={styles.mutedText}>Across {activeCropsCount} active crop{activeCropsCount === 1 ? '' : 's'}</Text>
            </View>
            <View style={[styles.card, s.summaryCard]}>
              <Text style={s.summaryIcon}>📍</Text>
              <Text style={styles.mutedText}>Total Active Cultivation</Text>
              <Text style={s.summaryVal}>{totalArea.toFixed(1)} acres</Text>
              <Text style={styles.mutedText}>{activeCropsCount} crops active in rotation</Text>
            </View>
          </View>

          <View style={s.secHead}>
            <Text style={s.secTitle}>Your Monitored Crops</Text>
            <Pressable onPress={() => go('/crop-calendar')}>
              <Text style={styles.linkText}>📅 Open Crop Calendar →</Text>
            </Pressable>
          </View>

          {crops.map((crop) => {
            const stats = crop.detailedAnalysis?.activityStats;
            const hasSync = stats && stats.total > 0;
            const statusColor = STATUS_COLOR[(crop.status || 'good').toLowerCase()] || colors.muted;
            return (
              <View key={crop.id} style={styles.card}>
                <View style={s.cropHead}>
                  <View style={s.cropInfo}>
                    <View style={s.cropTitleRow}>
                      <Text style={s.cropTitle}>{crop.name}</Text>
                      {hasSync ? <Text style={s.syncPill}>✓ {stats.completed}/{stats.total} Tasks Done</Text> : null}
                    </View>
                    <Text style={styles.mutedText}>{crop.area}</Text>
                  </View>
                  <Text style={[s.statusBadge, { color: statusColor, borderColor: statusColor }]}>{crop.status}</Text>
                </View>

                <View style={s.progressHead}>
                  <Text style={styles.mutedText}>Milestone Progress (Synced with Calendar)</Text>
                  <Text style={s.progressPct}>{crop.growthProgress}%</Text>
                </View>
                <View style={s.barTrack}>
                  <View style={[s.barFill, { width: `${Math.min(100, Math.max(crop.growthProgress, 4))}%` }]} />
                </View>

                {crop.detailedAnalysis?.nextActivity ? (
                  <View style={styles.infoBox}>
                    <Text style={styles.infoText}>⏰ <Text style={s.bold}>Next Field Task:</Text> {crop.detailedAnalysis.nextActivity.title} ({crop.detailedAnalysis.nextActivity.date})</Text>
                  </View>
                ) : null}

                <View style={s.metrics}>
                  <View style={s.metric}>
                    <Text style={styles.mutedText}>Predicted Yield</Text>
                    <Text style={s.metricVal}>{crop.predictedYield}</Text>
                  </View>
                  <View style={s.metric}>
                    <Text style={styles.mutedText}>Quality Score</Text>
                    <Text style={s.metricVal}>{crop.qualityScore}</Text>
                  </View>
                  <View style={s.metric}>
                    <Text style={styles.mutedText}>Expected Harvest</Text>
                    <Text style={s.metricVal}>{crop.harvestDate}</Text>
                  </View>
                </View>

                <Pressable onPress={() => handleViewAnalysis(crop.id)} style={styles.secondaryButton}>
                  <Text style={styles.secondaryButtonText}>🔍 View Detailed Analysis &amp; Field Diagnostics</Text>
                </Pressable>
              </View>
            );
          })}

          {crops.length === 0 ? (
            <View style={styles.card}>
              <Text style={s.emptyIcon}>🌾</Text>
              <Text style={s.emptyTitle}>No crops registered yet</Text>
              <Text style={[styles.mutedText, s.emptyText]}>Add your first crop to track real-time yield forecasts and crop calendar activities.</Text>
              <Pressable onPress={() => go('/(tabs)/add-crop')} style={styles.primaryButton}>
                <Text style={styles.primaryButtonText}>+ Add New Crop</Text>
              </Pressable>
            </View>
          ) : null}
        </>
      ) : null}

      <Modal visible={showAnalysis && !!selectedCrop} animationType="slide" transparent onRequestClose={handleCloseAnalysis}>
        <View style={s.modalOverlay}>
          <View style={s.modalCard}>
            <View style={s.modalHead}>
              <View style={s.modalTitleWrap}>
                <Text style={s.modalTitle}>{selectedCrop?.name} Yield Analysis</Text>
                <Text style={styles.mutedText}>{selectedCrop?.area}</Text>
              </View>
              <Pressable onPress={handleCloseAnalysis} style={s.closeBtn} accessibilityLabel="Close analysis">
                <Text style={s.closeBtnText}>✕</Text>
              </Pressable>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <View style={styles.infoBox}>
                <Text style={s.bold}>📅 Crop Calendar Task Synchronization</Text>
                <Text style={[styles.infoText, s.modalSub]}>
                  {selectedCrop?.detailedAnalysis?.activityStats?.total
                    ? `${selectedCrop.detailedAnalysis.activityStats.completed} of ${selectedCrop.detailedAnalysis.activityStats.total} field tasks completed`
                    : 'No calendar generated yet. Generate schedule to track tasks.'}
                </Text>
                {selectedCrop?.detailedAnalysis?.nextActivity ? (
                  <Text style={[styles.infoText, s.modalSub]}>
                    <Text style={s.bold}>Next Action: </Text>
                    {selectedCrop.detailedAnalysis.nextActivity.title} on {selectedCrop.detailedAnalysis.nextActivity.date}
                  </Text>
                ) : null}
              </View>

              <Text style={s.modalSecTitle}>Field Vitality &amp; Health Indices</Text>
              <View style={s.healthRow}>
                <Text style={s.healthLbl}>🌱 Soil Health Index</Text>
                <Text style={s.healthPct}>{selectedCrop?.detailedAnalysis?.soilHealth ?? 80}%</Text>
              </View>
              <View style={s.barTrack}>
                <View style={[s.barFill, { width: `${selectedCrop?.detailedAnalysis?.soilHealth ?? 80}%`, backgroundColor: colors.greenMid }]} />
              </View>
              <View style={s.healthRow}>
                <Text style={s.healthLbl}>💧 Irrigation &amp; Water Status</Text>
                <Text style={s.healthPct}>{selectedCrop?.detailedAnalysis?.waterStatus ?? 75}%</Text>
              </View>
              <View style={s.barTrack}>
                <View style={[s.barFill, { width: `${selectedCrop?.detailedAnalysis?.waterStatus ?? 75}%`, backgroundColor: colors.blue }]} />
              </View>
              <View style={s.pillRow}>
                <View style={s.pillBox}>
                  <Text style={styles.mutedText}>Pest &amp; Disease Risk</Text>
                  <Text style={s.pillVal}>🛡️ {selectedCrop?.detailedAnalysis?.pestRisk ?? 'Low'}</Text>
                </View>
                <View style={s.pillBox}>
                  <Text style={styles.mutedText}>Weather Impact</Text>
                  <Text style={s.pillVal}>☀️ {selectedCrop?.detailedAnalysis?.weatherImpact ?? 'Stable'}</Text>
                </View>
              </View>

              <Text style={s.modalSecTitle}>Soil Nutrient Status (kg/ha)</Text>
              <View style={s.nutrientRow}>
                {([
                  { name: 'Nitrogen (N)', val: selectedCrop?.detailedAnalysis?.nutrients?.nitrogen ?? 60, min: 45 },
                  { name: 'Phosphorus (P)', val: selectedCrop?.detailedAnalysis?.nutrients?.phosphorus ?? 40, min: 30 },
                  { name: 'Potassium (K)', val: selectedCrop?.detailedAnalysis?.nutrients?.potassium ?? 40, min: 30 },
                ] as const).map((nu) => (
                  <View key={nu.name} style={[styles.card, s.nutrientCard]}>
                    <Text style={styles.mutedText}>{nu.name}</Text>
                    <Text style={s.nutrientVal}>{nu.val}</Text>
                    <Text style={[s.nutrientStatus, { color: nu.val >= nu.min ? colors.greenMid : colors.error }]}>{nu.val >= nu.min ? 'Optimal' : 'Low'}</Text>
                  </View>
                ))}
              </View>

              <Text style={s.modalSecTitle}>Scientific Field Recommendations</Text>
              {selectedCrop?.detailedAnalysis?.recommendations && selectedCrop.detailedAnalysis.recommendations.length > 0 ? (
                selectedCrop.detailedAnalysis.recommendations.map((tip, idx) => (
                  <Text key={idx} style={s.recRow}>✓ {tip}</Text>
                ))
              ) : (
                <Text style={styles.mutedText}>Soil and field parameters are within healthy thresholds. Continue scheduled crop management.</Text>
              )}
            </ScrollView>

            <Pressable onPress={() => { handleCloseAnalysis(); go('/crop-calendar'); }} style={styles.primaryButton}>
              <Text style={styles.primaryButtonText}>Go to Crop Calendar</Text>
            </Pressable>
            <Pressable onPress={handleCloseAnalysis} style={styles.secondaryButton}>
              <Text style={styles.secondaryButtonText}>Done</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  summaryRow: { flexDirection: 'row', gap: 10 },
  summaryCard: { flex: 1 },
  summaryIcon: { fontSize: 22 },
  summaryVal: { fontSize: 22, fontWeight: '800', color: colors.ink, marginVertical: 4 },
  secHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginVertical: 8, gap: 8 },
  secTitle: { fontSize: 16, fontWeight: '700', color: colors.ink },
  cropHead: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  cropInfo: { flex: 1 },
  cropTitleRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  cropTitle: { fontSize: 17, fontWeight: '800', color: colors.ink },
  syncPill: { fontSize: 12, fontWeight: '700', color: colors.greenDeep, backgroundColor: colors.greenPale, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3, overflow: 'hidden' },
  statusBadge: { fontSize: 13, fontWeight: '700', borderWidth: 1, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 },
  progressHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 14 },
  progressPct: { fontSize: 14, fontWeight: '800', color: colors.ink },
  barTrack: { height: 10, backgroundColor: colors.border, borderRadius: 5, marginTop: 6, overflow: 'hidden' },
  barFill: { height: 10, borderRadius: 5, backgroundColor: colors.greenMid },
  bold: { fontWeight: '700', color: colors.ink },
  metrics: { flexDirection: 'row', gap: 8, marginTop: 12 },
  metric: { flex: 1, backgroundColor: colors.greenBg, borderRadius: 10, padding: 10 },
  metricVal: { fontSize: 14, fontWeight: '700', color: colors.ink, marginTop: 2 },
  emptyIcon: { fontSize: 36, textAlign: 'center' },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: colors.ink, textAlign: 'center', marginTop: 8 },
  emptyText: { textAlign: 'center', marginTop: 4 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: colors.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16, maxHeight: '88%' },
  modalHead: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 12 },
  modalTitleWrap: { flex: 1 },
  modalTitle: { fontSize: 18, fontWeight: '800', color: colors.ink },
  closeBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.greenBg },
  closeBtnText: { fontSize: 16, fontWeight: '700', color: colors.ink },
  modalSub: { marginTop: 4 },
  modalSecTitle: { fontSize: 15, fontWeight: '700', color: colors.ink, marginTop: 16, marginBottom: 8 },
  healthRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 },
  healthLbl: { fontSize: 14, color: colors.ink },
  healthPct: { fontSize: 14, fontWeight: '800', color: colors.ink },
  pillRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
  pillBox: { flex: 1, backgroundColor: colors.greenBg, borderRadius: 10, padding: 10 },
  pillVal: { fontSize: 14, fontWeight: '700', color: colors.ink, marginTop: 4 },
  nutrientRow: { flexDirection: 'row', gap: 8 },
  nutrientCard: { flex: 1, alignItems: 'center', marginBottom: 0 },
  nutrientVal: { fontSize: 20, fontWeight: '800', color: colors.ink, marginTop: 4 },
  nutrientStatus: { fontSize: 13, fontWeight: '700', marginTop: 2 },
  recRow: { fontSize: 14, color: colors.inkSecondary, lineHeight: 20, marginTop: 6 },
});
