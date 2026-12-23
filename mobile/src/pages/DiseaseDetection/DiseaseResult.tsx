import { useMemo } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { colors } from '../../theme/colors';
import { styles } from '../../theme/styles';
import PageHeader from '../../components/PageHeader';
import EmptyState from '../../components/EmptyState';

/** Port of frontend/src/pages/DiseaseDetection/DiseaseResult.tsx. */

interface DiseaseResultData {
  disease?: string;
  crop?: string;
  severity?: string;
  confidence?: number | string;
  treatment?: string | string[];
  prevention?: string | string[];
  alternatives?: { disease: string; crop?: string; confidence: number }[];
  features_detected?: Record<string, string>;
  image?: string;
  scannedAt?: string;
}

const FEATURE_LABELS: Record<string, string> = {
  green_coverage: 'Healthy green tissue',
  disease_lesions: 'Lesions / dead tissue',
  yellow_patches: 'Yellowing',
  rust_spots: 'Rust-coloured spots',
};

/** Bar colour per feature, from the website's DiseaseResult.css. */
const FEATURE_COLORS: Record<string, string> = {
  green_coverage: '#16A34A',
  disease_lesions: '#78350F',
  yellow_patches: '#EAB308',
  rust_spots: '#C2410C',
};

const toList = (value?: string | string[]): string[] => {
  if (!value) return [];
  if (Array.isArray(value)) return value.filter(Boolean);
  return value
    .split(/\n|•/)
    .map((item) => item.replace(/^[\s\-*]+/, '').trim())
    .filter(Boolean);
};

const normalizeConfidence = (value?: number | string): number | null => {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return null;
  // Supports either 0–1 or 0–100 API values.
  const percentage = parsed >= 0 && parsed <= 1 ? parsed * 100 : parsed;
  return Math.max(0, Math.min(100, percentage));
};

/** Severity badge colours, from the website's DiseaseResult.css. */
const severityStyle = (severity?: string): { bg: string; fg: string } => {
  switch ((severity || '').toLowerCase()) {
    case 'low':
    case 'mild':
      return { bg: '#E2F7E8', fg: '#18713A' };
    case 'moderate':
    case 'medium':
      return { bg: '#FFF2CF', fg: '#945D00' };
    case 'severe':
    case 'high':
    case 'critical':
      return { bg: '#FDE6E5', fg: '#B42318' };
    default:
      return { bg: '#EDF0ED', fg: '#59645B' };
  }
};

function SectionHeading({ icon, iconBg, title, sub }: { icon: string; iconBg: string; title: string; sub: string }) {
  return (
    <View style={s.sectionHeading}>
      <View style={[s.sectionIcon, { backgroundColor: iconBg }]}>
        <Text style={s.sectionIconText}>{icon}</Text>
      </View>
      <View style={s.sectionHeadingText}>
        <Text style={s.sectionTitle}>{title}</Text>
        <Text style={styles.mutedText}>{sub}</Text>
      </View>
    </View>
  );
}

export default function DiseaseResult() {
  const router = useRouter();
  // The result arrives ONLY via navigation params (the detection screen
  // passes it as a JSON string). Nothing is read from stored state, so a
  // deep link or refresh shows the empty state instead of a stale report.
  const params = useLocalSearchParams<{ result?: string }>();
  const data: DiseaseResultData = useMemo(() => {
    try {
      return params.result ? (JSON.parse(params.result) as DiseaseResultData) : {};
    } catch {
      return {};
    }
  }, [params.result]);
  const newScan = () => router.push('/disease-detection' as never);

  const preventionList = toList(data.prevention);
  const treatmentList = toList(data.treatment);
  const confidence = normalizeConfidence(data.confidence);

  const diseaseName = data.disease || 'Disease not identified';
  const cropName = data.crop || 'Crop not specified';

  const isHealthy = /healthy/i.test(diseaseName);
  const features = Object.entries(data.features_detected || {});
  const alternatives = (data.alternatives || []).filter((a) => a.confidence >= 1);

  const displayDate = new Date(data.scannedAt || Date.now()).toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  const sev = severityStyle(data.severity);

  if (!data.disease) {
    return (
      <ScrollView style={styles.page} contentContainerStyle={styles.scrollContent}>
        <PageHeader title="Disease Result" subtitle="Crop health report" />
        <View style={styles.card}>
          <Text style={[styles.title, s.emptyTitle]}>No scan to show</Text>
          <EmptyState icon="📸" text="Upload a photo of a crop leaf to get a disease report." />
          <Pressable style={styles.primaryButton} onPress={newScan}>
            <Text style={styles.primaryButtonText}>Scan a leaf →</Text>
          </Pressable>
        </View>
      </ScrollView>
    );
  }

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.scrollContent}>
      <PageHeader title="Disease Result" subtitle="Crop health report" />

      <Pressable style={styles.secondaryButton} onPress={newScan}>
        <Text style={styles.secondaryButtonText}>← New Scan</Text>
      </Pressable>

      <View style={s.header}>
        <View style={s.eyebrow}>
          <View style={s.eyebrowDot} />
          <Text style={s.eyebrowText}>FARMASSIST AI · CROP HEALTH</Text>
        </View>
        <Text style={s.reportTitle}>Crop Health Report</Text>
        <Text style={styles.mutedText}>Review your crop&apos;s assessment and learn about possible next steps.</Text>
        <Text style={s.reportDate}>Report viewed {displayDate}</Text>
      </View>

      {/* Diagnosis summary */}
      <View style={styles.card}>
        {data.image ? (
          <Image source={{ uri: data.image }} style={s.diagnosisImage} resizeMode="cover" />
        ) : (
          <View style={[s.diagnosisImage, s.imagePlaceholder]}>
            <Text style={s.placeholderEmoji}>🌱</Text>
          </View>
        )}
        <Text style={s.imageCaption}>Submitted crop image</Text>

        <Text style={s.eyebrowText}>PREDICTED CONDITION</Text>
        <Text style={s.diseaseName}>{diseaseName}</Text>
        <Text style={s.cropLabel}>🌿 Crop: {cropName}</Text>

        <View style={s.severityRow}>
          <Text style={styles.mutedText}>Reported severity</Text>
          <View style={[s.severityBadge, { backgroundColor: sev.bg }]}>
            <View style={[s.severityDot, { backgroundColor: sev.fg }]} />
            <Text style={[s.severityText, { color: sev.fg }]}>{data.severity || 'Not available'}</Text>
          </View>
        </View>

        <View style={s.confidenceBlock}>
          <View style={s.confidenceHeading}>
            <Text style={styles.mutedText}>AI prediction score</Text>
            <Text style={s.confidenceValue}>
              {confidence !== null ? `${confidence.toFixed(2)}%` : 'Not available'}
            </Text>
          </View>
          {confidence !== null ? (
            <View style={s.track}>
              <View style={[s.fill, { width: `${confidence}%`, backgroundColor: '#18713A' }]} />
            </View>
          ) : null}
          <Text style={s.confidenceNote}>
            This score reflects the model&apos;s prediction. It does not guarantee that the diagnosis is correct.
          </Text>
        </View>
      </View>

      {/* Overview */}
      <View style={styles.card}>
        <SectionHeading icon="ℹ" iconBg="#E9F2FF" title="Understanding the result" sub="A simple overview of the predicted condition" />
        <Text style={s.bodyText}>
          The AI model has classified your uploaded image as <Text style={s.strong}>{diseaseName}</Text>.
          {data.severity ? ` The returned assessment reports ${data.severity.toLowerCase()} severity.` : ''}
        </Text>
        <Text style={s.bodyText}>
          Use this result as an initial screening assessment. Check the plant for matching symptoms and consider other
          possible causes before deciding on treatment.
        </Text>
      </View>

      {/* What the model measured on the leaf */}
      {features.length > 0 ? (
        <View style={styles.card}>
          <SectionHeading icon="🔎" iconBg="#FFF3DC" title="What the scan found" sub="Share of the leaf area showing each feature" />
          {features.map(([key, value]) => {
            const pct = Math.min(100, parseFloat(value) || 0);
            return (
              <View key={key} style={s.featureBar}>
                <View style={s.featureBarHead}>
                  <Text style={s.featureLabel}>{FEATURE_LABELS[key] || key.replace(/_/g, ' ')}</Text>
                  <Text style={s.featureValue}>{value}</Text>
                </View>
                <View style={s.track}>
                  <View style={[s.fill, { width: `${pct}%`, backgroundColor: FEATURE_COLORS[key] || colors.greenMid }]} />
                </View>
              </View>
            );
          })}
          {alternatives.length > 0 && !isHealthy ? (
            <View style={s.alternatives}>
              <Text style={styles.mutedText}>Other possibilities the model considered</Text>
              {alternatives.map((a) => (
                <View key={a.disease} style={s.altRow}>
                  <Text style={s.altName}>{a.disease}</Text>
                  <Text style={s.altConf}>{a.confidence.toFixed(1)}%</Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Action plan */}
      <View style={styles.card}>
        <SectionHeading icon="✓" iconBg="#E4F7E8" title="Prevention & care" sub="Steps to help reduce disease spread" />
        {preventionList.length > 0 ? (
          preventionList.map((item, index) => (
            <View key={`${item}-${index}`} style={s.listRow}>
              <View style={s.listCheck}>
                <Text style={s.listCheckText}>✓</Text>
              </View>
              <Text style={s.listText}>{item}</Text>
            </View>
          ))
        ) : (
          <Text style={styles.mutedText}>No prevention guidance was returned by the service.</Text>
        )}
      </View>

      <View style={styles.card}>
        <SectionHeading icon="✚" iconBg="#E9F2FF" title="Treatment guidance" sub="Review options carefully before applying products" />
        {treatmentList.length > 0 ? (
          treatmentList.map((item, index) => (
            <View key={`${item}-${index}`} style={s.listRow}>
              <View style={s.listCheck}>
                <Text style={s.listCheckText}>•</Text>
              </View>
              <Text style={s.listText}>{item}</Text>
            </View>
          ))
        ) : (
          <Text style={styles.mutedText}>No treatment guidance was returned by the service.</Text>
        )}
        <View style={s.caution}>
          <Text style={s.cautionTitle}>Before applying a treatment</Text>
          <Text style={s.cautionText}>
            Confirm the disease and consult local agricultural guidance. Use only products approved for the crop and
            disease in your location, following the product label. Do not assume that a suggested treatment will cure
            the infection.
          </Text>
        </View>
      </View>

      {/* Next steps */}
      <View style={[styles.card, s.nextSteps]}>
        <Text style={s.nextStepsIcon}>🌾</Text>
        <View style={s.nextStepsBody}>
          <Text style={s.nextStepsTitle}>What should you do next?</Text>
          <Text style={s.bodyText}>
            Compare the plant&apos;s symptoms with the reference information, inspect nearby plants, and seek
            confirmation from an agricultural expert if the symptoms are unclear or the condition is worsening.
          </Text>
          <Pressable style={styles.primaryButton} onPress={newScan}>
            <Text style={styles.primaryButtonText}>Upload Another Image →</Text>
          </Pressable>
        </View>
      </View>

      {/* Disclaimer */}
      <View style={[styles.card, s.disclaimer]}>
        <Text style={s.disclaimerIcon}>⚠️</Text>
        <View style={s.disclaimerBody}>
          <Text style={s.disclaimerTitle}>AI-assisted assessment</Text>
          <Text style={s.disclaimerText}>
            This report is for informational purposes and is not a laboratory-confirmed diagnosis. Model predictions
            may be incorrect, especially for unclear images or unsupported crops. Confirm important decisions with a
            qualified agricultural professional.
          </Text>
        </View>
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  emptyTitle: { textAlign: 'center' },
  header: { marginTop: 20, marginBottom: 16 },
  eyebrow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  eyebrowDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#2C9A54' },
  eyebrowText: { color: '#238044', fontSize: 11, fontWeight: '800', letterSpacing: 1.5 },
  reportTitle: { fontSize: 28, fontWeight: '800', color: colors.ink, marginTop: 10, marginBottom: 6 },
  reportDate: { color: colors.muted, fontSize: 12, marginTop: 10 },
  diagnosisImage: { width: '100%', height: 240, borderRadius: 15, backgroundColor: '#EDF3EB' },
  imagePlaceholder: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#EDF5EC' },
  placeholderEmoji: { fontSize: 56 },
  imageCaption: { textAlign: 'center', color: colors.muted, fontSize: 12, marginTop: 10, marginBottom: 16 },
  diseaseName: { fontSize: 26, fontWeight: '800', color: colors.ink, marginTop: 10, marginBottom: 8 },
  cropLabel: { color: colors.muted, fontSize: 14, marginBottom: 20 },
  severityRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 },
  severityBadge: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999 },
  severityDot: { width: 7, height: 7, borderRadius: 4 },
  severityText: { fontSize: 12, fontWeight: '800' },
  confidenceBlock: { marginTop: 24 },
  confidenceHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  confidenceValue: { color: '#176534', fontSize: 19, fontWeight: '800' },
  track: { height: 9, borderRadius: 99, backgroundColor: '#E8EEE7', overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 99 },
  confidenceNote: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 10 },
  sectionHeading: { flexDirection: 'row', alignItems: 'flex-start', gap: 14, marginBottom: 18 },
  sectionIcon: { width: 43, height: 43, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  sectionIconText: { fontSize: 20, fontWeight: '800' },
  sectionHeadingText: { flex: 1 },
  sectionTitle: { fontSize: 18, fontWeight: '800', color: colors.ink, marginBottom: 4 },
  bodyText: { color: colors.inkSecondary, fontSize: 14, lineHeight: 24, marginBottom: 12 },
  strong: { fontWeight: '700', color: colors.greenDeep },
  featureBar: { marginBottom: 14 },
  featureBarHead: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  featureLabel: { fontSize: 13, color: colors.inkSecondary },
  featureValue: { fontSize: 13, fontWeight: '700', color: colors.ink },
  alternatives: { marginTop: 8, paddingTop: 16, borderTopWidth: 1, borderTopColor: '#D6E2D8', borderStyle: 'dashed' },
  altRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: colors.greenBg,
    marginTop: 6,
  },
  altName: { fontSize: 13, color: colors.ink },
  altConf: { fontSize: 13, fontWeight: '700', color: colors.ink },
  listRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 11, marginBottom: 14 },
  listCheck: { width: 23, height: 23, borderRadius: 12, backgroundColor: '#E4F7E8', alignItems: 'center', justifyContent: 'center' },
  listCheckText: { color: '#18713A', fontSize: 12, fontWeight: '800' },
  listText: { flex: 1, fontSize: 13, color: colors.inkSecondary, lineHeight: 22 },
  caution: { marginTop: 10, padding: 16, borderWidth: 1, borderColor: '#F1DFB7', borderRadius: 12, backgroundColor: '#FFFAF0' },
  cautionTitle: { color: '#80530C', fontSize: 13, fontWeight: '700' },
  cautionText: { color: '#806E4D', fontSize: 12, lineHeight: 20, marginTop: 7 },
  nextSteps: { flexDirection: 'row', gap: 14, backgroundColor: '#EDF8ED', borderColor: '#CFE5D0' },
  nextStepsIcon: { fontSize: 25 },
  nextStepsBody: { flex: 1 },
  nextStepsTitle: { fontSize: 18, fontWeight: '800', color: colors.ink, marginBottom: 8 },
  disclaimer: { flexDirection: 'row', gap: 12, backgroundColor: '#FBFBF6', borderColor: '#E6E8D7' },
  disclaimerIcon: { fontSize: 19 },
  disclaimerBody: { flex: 1 },
  disclaimerTitle: { color: '#4F5D45', fontSize: 12, fontWeight: '700' },
  disclaimerText: { color: '#7B8376', fontSize: 12, lineHeight: 20, marginTop: 6 },
});
