import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Svg, { Circle, Defs, G, LinearGradient, Path, Stop, Text as SvgText } from 'react-native-svg';
import API, { MARKET_TIMEOUT, apiError } from '../../services/api';
import { colors } from '../../theme/colors';
import { styles } from '../../theme/styles';
import PageHeader from '../../components/PageHeader';
import Loading from '../../components/Loading';
import ErrorCard from '../../components/ErrorCard';
import EmptyState from '../../components/EmptyState';

interface TrendPoint {
  date: string;
  price: number;
  markets: number;
}

interface Mandi {
  name: string;
  district: string;
  state: string;
  price: number;
  minPrice: number;
  maxPrice: number;
  variety?: string;
  date: string;
  isLocal: boolean;
  isBest: boolean;
}

interface MarketData {
  crop: string;
  source: 'live' | 'estimate';
  message?: string;
  scopeLabel?: string | null;
  price: number;
  change: number | null;
  changeBasis?: string | null;
  minPrice: number | null;
  maxPrice: number | null;
  latestDate: string | null;
  trend: TrendPoint[];
  mandis: Mandi[];
  productionCost: number;
  msp?: number | null;
  expectedQuintals: number | null;
  myAcres: number;
  advisory: string[];
}

const QUICK_CROPS = ['Wheat', 'Rice', 'Soybean', 'Cotton', 'Onion', 'Tomato', 'Potato', 'Maize'];
const inr = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN');

/** SVG line chart of daily average modal price (website TrendChart, ported to react-native-svg). */
function TrendChart({ points }: { points: TrendPoint[] }) {
  const W = 640;
  const H = 240;
  const PAD = { l: 8, r: 8, t: 36, b: 38 };
  const prices = points.map((p) => p.price);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const span = Math.max(max - min, max * 0.02, 1);
  const x = (i: number) => PAD.l + (i * (W - PAD.l - PAD.r)) / Math.max(points.length - 1, 1);
  const y = (v: number) => PAD.t + (1 - (v - min) / span) * (H - PAD.t - PAD.b);
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.price).toFixed(1)}`).join(' ');
  const area = `${line} L${x(points.length - 1)},${H - PAD.b} L${x(0)},${H - PAD.b} Z`;
  const labelEvery = Math.ceil(points.length / 6);
  const maxIdx = prices.indexOf(max);
  const minIdx = prices.indexOf(min);

  return (
    <Svg width="100%" height={240} viewBox={`0 0 ${W} ${H}`}>
      <Defs>
        <LinearGradient id="mkArea" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0%" stopColor="#16A34A" stopOpacity="0.28" />
          <Stop offset="100%" stopColor="#16A34A" stopOpacity="0" />
        </LinearGradient>
      </Defs>
      <Path d={area} fill="url(#mkArea)" />
      <Path d={line} fill="none" stroke="#16A34A" strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
      {points.map((p, i) => (
        <G key={p.date}>
          <Circle
            cx={x(i)}
            cy={y(p.price)}
            r={i === points.length - 1 ? 5.5 : 3.5}
            fill="#fff"
            stroke="#16A34A"
            strokeWidth={2.5}
          />
          {(i % labelEvery === 0 || i === points.length - 1) && (
            <SvgText
              x={x(i)}
              y={H - 8}
              textAnchor={i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle'}
              fontSize={11}
              fill={colors.muted}
            >
              {p.date}
            </SvgText>
          )}
          {(i === maxIdx || i === minIdx || i === points.length - 1) && (
            <SvgText
              x={x(i)}
              y={y(p.price) - 10}
              textAnchor={i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle'}
              fontSize={12}
              fontWeight="700"
              fill={colors.ink}
            >
              {inr(p.price)}
            </SvgText>
          )}
        </G>
      ))}
    </Svg>
  );
}

export default function MarketPrice() {
  const [cropList, setCropList] = useState<string[]>([]);
  const [myCrops, setMyCrops] = useState<string[]>([]);
  const [selectedCrop, setSelectedCrop] = useState<string>('');
  const [marketData, setMarketData] = useState<MarketData | null>(null);
  const [loadingCrops, setLoadingCrops] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [qtyText, setQtyText] = useState('30');
  const [showAllMandis, setShowAllMandis] = useState(false);
  const [showAllCrops, setShowAllCrops] = useState(false);

  const loadCrops = useCallback(async () => {
    try {
      const res = await API.get<{ crops: string[]; myCrops: string[] }>('/market/crops');
      setCropList(res.data.crops);
      setMyCrops(res.data.myCrops);
      setSelectedCrop(res.data.myCrops[0] || 'Wheat');
    } catch {
      setCropList(QUICK_CROPS);
      setSelectedCrop('Wheat');
    } finally {
      setLoadingCrops(false);
    }
  }, []);

  // Latest request wins: a slow response for a previously selected crop is ignored.
  const marketReqId = useRef(0);
  const loadMarket = useCallback(async (crop: string) => {
    const id = ++marketReqId.current;
    try {
      setLoading(true);
      setError('');
      setShowAllMandis(false);
      const res = await API.get<MarketData>('/market', { params: { crop }, timeout: MARKET_TIMEOUT });
      if (id !== marketReqId.current) return;
      setMarketData(res.data);
      setQtyText(String(res.data.expectedQuintals || 30));
    } catch (err) {
      if (id !== marketReqId.current) return;
      setMarketData(null);
      setError(apiError(err, 'Could not load market prices'));
    } finally {
      if (id === marketReqId.current) setLoading(false);
    }
  }, []);

  useEffect(() => { loadCrops(); }, [loadCrops]);

  useEffect(() => {
    if (!selectedCrop) return;
    loadMarket(selectedCrop);
  }, [selectedCrop, loadMarket]);

  // Refresh rates every time the user returns to this tab (website: useIonViewWillEnter).
  useFocusEffect(useCallback(() => {
    if (selectedCrop) loadMarket(selectedCrop);
  }, [selectedCrop, loadMarket]));

  const chips = useMemo(
    () => [...new Set([...myCrops, ...QUICK_CROPS])].filter((c) => cropList.includes(c)),
    [myCrops, cropList],
  );
  const otherCrops = useMemo(() => cropList.filter((c) => !chips.includes(c)), [cropList, chips]);

  const quantity = Math.max(1, parseInt(qtyText, 10) || 1);
  const productionCost = marketData?.productionCost || 0;
  const sellingPrice = marketData?.price || 0;
  const profitPerQuintal = sellingPrice - productionCost;
  const totalCost = productionCost * quantity;
  const revenue = sellingPrice * quantity;
  const totalProfit = revenue - totalCost;
  const margin = totalCost > 0 ? ((totalProfit / totalCost) * 100).toFixed(1) : '0';
  const mandis = showAllMandis ? marketData?.mandis || [] : (marketData?.mandis || []).slice(0, 6);

  if (loadingCrops && !selectedCrop) return <Loading text="Loading commodities…" />;

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.scrollContent}>
      <PageHeader title="Mandi Market Rates" subtitle="Live APMC prices from Agmarknet (data.gov.in)" />

      <View style={styles.card}>
        <Text style={styles.label}>🌾 Select commodity</Text>
        <Text style={styles.mutedText}>{myCrops.length ? 'Your crops are listed first' : 'Choose a crop to see current mandi prices'}</Text>
        <View style={s.chips}>
          {chips.map((crop) => (
            <Pressable
              key={crop}
              style={[s.chip, selectedCrop === crop && s.chipActive]}
              onPress={() => setSelectedCrop(crop)}
            >
              <Text style={[s.chipText, selectedCrop === crop && s.chipTextActive]}>
                {myCrops.includes(crop) ? '🌱 ' : ''}{crop}
              </Text>
            </Pressable>
          ))}
        </View>
        {otherCrops.length > 0 && (
          <>
            <Pressable onPress={() => setShowAllCrops(!showAllCrops)}>
              <Text style={styles.linkText}>{showAllCrops ? 'Hide all commodities ↑' : `All commodities (${cropList.length}) ↓`}</Text>
            </Pressable>
            {showAllCrops && (
              <View style={s.chips}>
                {otherCrops.map((crop) => (
                  <Pressable
                    key={crop}
                    style={[s.chip, selectedCrop === crop && s.chipActive]}
                    onPress={() => setSelectedCrop(crop)}
                  >
                    <Text style={[s.chipText, selectedCrop === crop && s.chipTextActive]}>{crop}</Text>
                  </Pressable>
                ))}
              </View>
            )}
          </>
        )}
      </View>

      {loading && !marketData && (
        <View style={styles.card}>
          <ActivityIndicator size="large" color={colors.greenMid} />
          <Text style={[styles.mutedText, s.center]}>Fetching latest mandi arrivals for {selectedCrop}…</Text>
          <Text style={[styles.mutedText, s.center]}>Government data can take a few seconds</Text>
        </View>
      )}

      {!loading && error ? <ErrorCard message={error} onRetry={() => selectedCrop && loadMarket(selectedCrop)} /> : null}

      {!loading && !error && !marketData && (
        <EmptyState icon="📈" text={`No market data available for ${selectedCrop || 'this crop'} right now.`} />
      )}

      {!loading && marketData && (
        <>
          {marketData.source === 'estimate' && marketData.message ? (
            <View style={styles.infoBox}>
              <Text style={styles.infoText}>ℹ️ {marketData.message}</Text>
            </View>
          ) : null}

          <View style={s.priceCard}>
            <View style={s.priceTop}>
              <View style={s.priceTopLeft}>
                <Text style={s.priceTag}>
                  {marketData.source === 'live'
                    ? `AVG MODAL PRICE · ${(marketData.scopeLabel || 'INDIA').toUpperCase()}`
                    : 'MSP / BENCHMARK'}
                </Text>
                <Text style={s.priceCrop}>{marketData.crop}</Text>
              </View>
              {marketData.change !== null && (
                <View style={[s.changeBadge, marketData.change < 0 && s.changeDown]}>
                  <Text style={s.changeText}>
                    {marketData.change >= 0 ? '↗ +' : '↘ '}{marketData.change}%
                  </Text>
                </View>
              )}
            </View>

            <Text style={s.priceAmount}>
              <Text style={s.currency}>₹</Text>
              {marketData.price.toLocaleString('en-IN')}
              <Text style={s.unit}> / quintal</Text>
            </Text>

            {marketData.minPrice !== null && marketData.maxPrice !== null && (
              <Text style={s.metaPill}>Range (7 days): {inr(marketData.minPrice)} – {inr(marketData.maxPrice)}</Text>
            )}
            {marketData.latestDate ? (
              <Text style={s.metaPill}>Latest arrivals: {marketData.latestDate}</Text>
            ) : null}
            {marketData.msp && marketData.source === 'live' ? (
              <Text style={s.metaPill}>MSP: {inr(marketData.msp)}</Text>
            ) : null}
            {marketData.changeBasis && marketData.change !== null ? (
              <Text style={s.changeNote}>Change {marketData.changeBasis}</Text>
            ) : null}
          </View>

          {marketData.trend.length >= 2 && (
            <View style={styles.card}>
              <View style={s.secHead}>
                <Text style={styles.title}>📈 Daily price trend</Text>
                <Text style={s.secBadge}>Last {marketData.trend.length} trading days</Text>
              </View>
              <TrendChart points={marketData.trend} />
              <Text style={styles.mutedText}>Average modal price across reporting mandis · ₹ per quintal (100 kg)</Text>
            </View>
          )}

          {marketData.mandis.length > 0 && (
            <View style={styles.card}>
              <View style={s.secHead}>
                <Text style={styles.title}>📍 Mandi rates</Text>
                <Text style={s.secBadge}>{marketData.mandis.length} mandis</Text>
              </View>
              {mandis.map((mandi) => (
                <View key={`${mandi.name}-${mandi.district}`} style={[s.mandiRow, mandi.isBest && s.mandiBest]}>
                  <View style={s.mandiLeft}>
                    <Text style={s.mandiName}>{mandi.name}</Text>
                    <View style={s.badgeRow}>
                      {mandi.isBest ? <Text style={[s.badge, s.badgeBest]}>Top rate</Text> : null}
                      {mandi.isLocal ? <Text style={[s.badge, s.badgeLocal]}>Your district</Text> : null}
                    </View>
                    <Text style={styles.mutedText}>📍 {mandi.district} • {mandi.date}</Text>
                  </View>
                  <View style={s.mandiPrice}>
                    <Text style={s.mandiPriceVal}>{inr(mandi.price)}</Text>
                    <Text style={styles.mutedText}>{inr(mandi.minPrice)}–{inr(mandi.maxPrice)}</Text>
                  </View>
                </View>
              ))}
              {marketData.mandis.length > 6 && (
                <Pressable onPress={() => setShowAllMandis(!showAllMandis)} style={s.showMore}>
                  <Text style={styles.linkText}>
                    {showAllMandis ? 'Show fewer' : `Show all ${marketData.mandis.length} mandis`}
                  </Text>
                </Pressable>
              )}
            </View>
          )}

          <View style={styles.card}>
            <View style={s.secHead}>
              <Text style={styles.title}>💰 Profit estimate</Text>
              <View style={s.qtyRow}>
                <Text style={styles.mutedText}>Harvest:</Text>
                <TextInput
                  value={qtyText}
                  onChangeText={(t) => setQtyText(t.replace(/[^\d]/g, ''))}
                  keyboardType="number-pad"
                  style={s.qtyInput}
                  accessibilityLabel="Harvest quantity in quintals"
                />
                <Text style={styles.mutedText}>qtl</Text>
              </View>
            </View>
            {marketData.expectedQuintals ? (
              <Text style={styles.mutedText}>
                Pre-filled from your {marketData.myAcres} acres of {marketData.crop} × average yield. Adjust if you expect more or less.
              </Text>
            ) : null}

            <View style={s.profitGrid}>
              <View style={s.profitMetric}>
                <Text style={styles.mutedText}>Est. cost of cultivation</Text>
                <Text style={s.metricVal}>{inr(productionCost)}/qtl</Text>
              </View>
              <View style={s.profitMetric}>
                <Text style={styles.mutedText}>Current market rate</Text>
                <Text style={s.metricVal}>{inr(sellingPrice)}/qtl</Text>
              </View>
            </View>

            <View style={[s.profitBanner, profitPerQuintal < 0 && s.profitLoss]}>
              <View>
                <Text style={s.bannerSub}>Net return per quintal</Text>
                <Text style={s.bannerAmt}>{inr(profitPerQuintal)}</Text>
              </View>
              <Text style={s.marginBadge}>Margin: {margin}%</Text>
            </View>

            <View style={s.sumRow}>
              <Text style={styles.mutedText}>Total cost ({quantity} qtl):</Text>
              <Text style={s.sumVal}>{inr(totalCost)}</Text>
            </View>
            <View style={s.sumRow}>
              <Text style={styles.mutedText}>Gross revenue:</Text>
              <Text style={s.sumVal}>{inr(revenue)}</Text>
            </View>
            <View style={[s.sumRow, s.sumTotal]}>
              <Text style={s.sumTotalLbl}>Net estimated profit:</Text>
              <Text style={[s.sumVal, s.sumTotalVal]}>{inr(totalProfit)}</Text>
            </View>
          </View>

          {marketData.advisory.length > 0 && (
            <View style={styles.card}>
              <Text style={styles.title}>💡 Selling advice for {marketData.crop}</Text>
              <Text style={styles.mutedText}>Based on the latest mandi data</Text>
              {marketData.advisory.map((tip, i) => (
                <Text key={i} style={s.tip}>📌 {tip}</Text>
              ))}
            </View>
          )}
        </>
      )}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: colors.surface,
  },
  chipActive: { backgroundColor: colors.greenMid, borderColor: colors.greenMid },
  chipText: { fontSize: 14, color: colors.ink, fontWeight: '600' },
  chipTextActive: { color: '#fff' },
  center: { textAlign: 'center', marginTop: 8 },
  priceCard: { backgroundColor: colors.greenDeep, borderRadius: 16, padding: 18, marginBottom: 12 },
  priceTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  priceTopLeft: { flex: 1 },
  priceTag: { color: '#DCFCE7', fontSize: 11, fontWeight: '700', letterSpacing: 0.5 },
  priceCrop: { color: '#fff', fontSize: 22, fontWeight: '800', marginTop: 4 },
  changeBadge: { backgroundColor: colors.greenMid, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6 },
  changeDown: { backgroundColor: colors.error },
  changeText: { color: '#fff', fontSize: 13, fontWeight: '800' },
  priceAmount: { color: '#fff', fontSize: 36, fontWeight: '800', marginTop: 12 },
  currency: { fontSize: 24 },
  unit: { fontSize: 14, fontWeight: '600', color: '#DCFCE7' },
  metaPill: { color: '#DCFCE7', fontSize: 13, marginTop: 8 },
  changeNote: { color: '#DCFCE7', fontSize: 12, marginTop: 8, fontStyle: 'italic' },
  secHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, gap: 8 },
  secBadge: { fontSize: 12, color: colors.muted, backgroundColor: colors.greenBg, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3, overflow: 'hidden' },
  mandiRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: 8,
  },
  mandiBest: { backgroundColor: colors.greenPale, marginHorizontal: -16, paddingHorizontal: 16 },
  mandiLeft: { flex: 1 },
  mandiName: { fontSize: 15, fontWeight: '700', color: colors.ink },
  badgeRow: { flexDirection: 'row', gap: 6, marginVertical: 4 },
  badge: { fontSize: 11, fontWeight: '700', borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2, overflow: 'hidden' },
  badgeBest: { backgroundColor: colors.greenMid, color: '#fff' },
  badgeLocal: { backgroundColor: colors.blueBg, color: colors.blue },
  mandiPrice: { alignItems: 'flex-end' },
  mandiPriceVal: { fontSize: 16, fontWeight: '800', color: colors.ink },
  showMore: { alignItems: 'center', paddingTop: 10 },
  qtyRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  qtyInput: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 15,
    color: colors.ink,
    minWidth: 64,
    textAlign: 'center',
    backgroundColor: colors.surface,
  },
  profitGrid: { flexDirection: 'row', gap: 12, marginTop: 12 },
  profitMetric: { flex: 1 },
  metricVal: { fontSize: 16, fontWeight: '700', color: colors.ink, marginTop: 2 },
  profitBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.greenPale,
    borderRadius: 12,
    padding: 14,
    marginTop: 12,
  },
  profitLoss: { backgroundColor: colors.errorBg },
  bannerSub: { fontSize: 12, color: colors.inkSecondary },
  bannerAmt: { fontSize: 22, fontWeight: '800', color: colors.ink, marginTop: 2 },
  marginBadge: { fontSize: 13, fontWeight: '700', color: colors.greenDeep },
  sumRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.border, marginTop: 8 },
  sumVal: { fontSize: 14, fontWeight: '600', color: colors.ink },
  sumTotal: { borderTopWidth: 2, borderTopColor: colors.ink },
  sumTotalLbl: { fontSize: 14, fontWeight: '700', color: colors.ink },
  sumTotalVal: { fontSize: 16, fontWeight: '800' },
  tip: { fontSize: 14, color: colors.ink, lineHeight: 20, marginTop: 8 },
});
