import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import API, { apiError, DISEASE_TIMEOUT } from '../../services/api';
import { timeAgo } from '../../utils/format';
import { colors } from '../../theme/colors';
import { styles } from '../../theme/styles';
import PageHeader from '../../components/PageHeader';

/** Port of frontend/src/pages/DiseaseDetection/DiseaseDetection.tsx. */

interface Scan {
  _id: string;
  disease: string;
  crop?: string;
  severity?: string;
  confidence?: number;
  healthy?: boolean;
  createdAt: string;
}

const TIPS = [
  { icon: '☀️', text: 'Use natural daylight — avoid flash and harsh shadows' },
  { icon: '🍃', text: 'Fill the frame with one affected leaf' },
  { icon: '🎯', text: 'Keep the camera steady so spots are sharp' },
  { icon: '🔍', text: 'Show both healthy and diseased parts of the leaf' },
];

const MAX_BYTES = 15 * 1024 * 1024;

/**
 * Downscales the photo to a max-720px JPEG at quality 0.82 — the app
 * equivalent of the website's canvas downscale (DiseaseDetection.toPreview).
 * The processed file is both the on-screen preview and the upload.
 */
const processImage = async (asset: ImagePicker.ImagePickerAsset) => {
  const scale = Math.min(1, 720 / Math.max(asset.width, asset.height));
  const width = Math.round(asset.width * scale);
  const height = Math.round(asset.height * scale);
  const image = await ImageManipulator.manipulate(asset.uri).resize({ width, height }).renderAsync();
  return image.saveAsync({ compress: 0.82, format: SaveFormat.JPEG });
};

export default function DiseaseDetection() {
  const router = useRouter();
  const [preview, setPreview] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState('');
  const [history, setHistory] = useState<Scan[]>([]);

  // History is secondary: a failed load just leaves the section hidden,
  // exactly like the website (loadHistory swallows errors).
  const loadHistory = useCallback(() => {
    API.get<Scan[]>('/disease/history')
      .then((r) => setHistory(Array.isArray(r.data) ? r.data : []))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);
  // Refresh the scan list every time the user returns (website: useIonViewWillEnter).
  useFocusEffect(
    useCallback(() => {
      loadHistory();
    }, [loadHistory]),
  );

  const handleAsset = async (asset: ImagePicker.ImagePickerAsset) => {
    setError('');
    if (asset.mimeType && !/^image\/(jpe?g|png|webp)$/i.test(asset.mimeType)) {
      setError('Please choose a JPG, PNG or WebP photo.');
      return;
    }
    if (asset.fileSize && asset.fileSize > MAX_BYTES) {
      setError('This photo is larger than 15 MB. Please choose a smaller one.');
      return;
    }

    let image = '';
    try {
      const processed = await processImage(asset);
      image = processed.uri;
      setPreview(image);
    } catch {
      setError('Could not read this image');
      return;
    }

    const formData = new FormData();
    formData.append('image', { uri: image, name: 'leaf.jpg', type: 'image/jpeg' } as unknown as Blob);

    try {
      setAnalyzing(true);
      const res = await API.post('/disease/detect', formData, {
        timeout: DISEASE_TIMEOUT,
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      // The backend's 503 ("The disease detection service is not running…")
      // surfaces verbatim through apiError — no fallback, same as the website.
      const result = { ...(res.data as object), image, scannedAt: new Date().toISOString() };
      setPreview('');
      // Result travels via navigation params — never sessionStorage (it does
      // not exist in the app).
      router.push({ pathname: '/disease-result', params: { result: JSON.stringify(result) } } as never);
    } catch (err) {
      setError(apiError(err, 'Detection failed. Please try another photo.'));
    } finally {
      setAnalyzing(false);
    }
  };

  const pick = async (fromCamera: boolean) => {
    if (analyzing) return;
    setError('');
    try {
      const result = fromCamera
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
      if (result.canceled || !result.assets?.[0]) return;
      await handleAsset(result.assets[0]);
    } catch (err) {
      setError(apiError(err, 'Could not open the camera or photo library. Please try again.'));
    }
  };

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.scrollContent}>
      <PageHeader title="Disease Detection" subtitle="AI leaf scan for 38 crop diseases" />

      <View style={styles.card}>
        {preview ? (
          <View>
            <Image source={{ uri: preview }} style={s.previewImage} resizeMode="cover" />
            {analyzing ? (
              <View style={s.scanning}>
                <ActivityIndicator size="large" color={colors.greenMid} />
                <Text style={s.scanningText}>Analysing leaf…</Text>
              </View>
            ) : null}
          </View>
        ) : (
          <View style={s.drop}>
            <Text style={s.dropIcon}>🌿</Text>
            <Text style={s.dropTitle}>Scan a crop leaf</Text>
            <Text style={[styles.mutedText, s.dropSub]}>
              Take a clear photo of an affected leaf. The AI identifies the disease and suggests treatment.
            </Text>
          </View>
        )}

        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>⚠️ {error}</Text>
          </View>
        ) : null}

        <Pressable
          style={[styles.primaryButton, analyzing && styles.primaryButtonDisabled]}
          onPress={() => pick(true)}
          disabled={analyzing}
        >
          <Text style={styles.primaryButtonText}>📷 Take photo</Text>
        </Pressable>
        <Pressable
          style={[styles.secondaryButton, analyzing && styles.primaryButtonDisabled]}
          onPress={() => pick(false)}
          disabled={analyzing}
        >
          <Text style={styles.secondaryButtonText}>🖼️ Upload from gallery</Text>
        </Pressable>
      </View>

      <Text style={s.sectionTitle}>Tips for an accurate result</Text>
      {TIPS.map((t) => (
        <View key={t.text} style={s.tip}>
          <Text style={s.tipIcon}>{t.icon}</Text>
          <Text style={s.tipText}>{t.text}</Text>
        </View>
      ))}

      {history.length > 0 ? (
        <>
          <Text style={s.sectionTitle}>Your recent scans</Text>
          <View style={styles.card}>
            {history.slice(0, 8).map((scan, i) => (
              <View key={scan._id} style={[s.historyRow, i > 0 && s.historyRowBorder]}>
                <View
                  style={[
                    s.dot,
                    {
                      backgroundColor: scan.healthy
                        ? colors.greenMid
                        : /severe/i.test(scan.severity || '')
                          ? colors.error
                          : colors.amber,
                    },
                  ]}
                />
                <View style={s.historyBody}>
                  <Text style={s.historyName}>{scan.disease}</Text>
                  <Text style={styles.mutedText}>
                    {[scan.crop, scan.severity && !scan.healthy ? `${scan.severity} severity` : null, timeAgo(scan.createdAt)]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
                {scan.confidence !== undefined ? <Text style={s.badge}>{Math.round(scan.confidence)}%</Text> : null}
              </View>
            ))}
          </View>
        </>
      ) : null}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  previewImage: { width: '100%', height: 240, borderRadius: 12, backgroundColor: colors.greenBg },
  scanning: { alignItems: 'center', gap: 8, paddingVertical: 16 },
  scanningText: { color: colors.muted, fontSize: 14 },
  drop: { alignItems: 'center', paddingVertical: 20 },
  dropIcon: { fontSize: 44, marginBottom: 8 },
  dropTitle: { fontSize: 18, fontWeight: '700', color: colors.ink, marginBottom: 6 },
  dropSub: { textAlign: 'center' },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: colors.ink, marginTop: 8, marginBottom: 10 },
  tip: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10, paddingHorizontal: 4 },
  tipIcon: { fontSize: 18 },
  tipText: { flex: 1, fontSize: 14, color: colors.inkSecondary, lineHeight: 20 },
  historyRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  historyRowBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  dot: { width: 10, height: 10, borderRadius: 5 },
  historyBody: { flex: 1 },
  historyName: { fontSize: 14, fontWeight: '600', color: colors.ink },
  badge: {
    backgroundColor: colors.greenPale,
    color: colors.greenDeep,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
    fontSize: 12,
    fontWeight: '700',
    overflow: 'hidden',
  },
});
