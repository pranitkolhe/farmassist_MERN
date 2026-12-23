import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import API, { apiError } from '../../services/api';
import { colors } from '../../theme/colors';
import { styles } from '../../theme/styles';
import PageHeader from '../../components/PageHeader';
import Loading from '../../components/Loading';
import ErrorCard from '../../components/ErrorCard';
import EmptyState from '../../components/EmptyState';
import { formatDate } from '../../utils/format';

/**
 * Crop Reports — port of frontend/src/pages/CropReports/CropReports.tsx.
 * Same data flow as the website: pick a crop, fetch weather / yield /
 * fertilizer / calendar / disease / market in parallel (each fails
 * gracefully), then POST /reports/crop/:cropId/explain for the AI
 * explanation. The preview renders in-app; Download PDF generates the
 * PDF in the app with expo-print and shares it with expo-sharing
 * (window.print / window.open do not exist in React Native).
 */

type AnyObj = Record<string, any>;

interface CropItem {
  _id?: string;
  id?: string;
  cropName?: string;
  name?: string;
  area?: number;
  unit?: string;
  plantedDate?: string;
  soilType?: string;
  temperature?: number;
  nitrogen?: number;
  phosphorus?: number;
  potassium?: number;
  currentStage?: string;
  status?: string;
  harvestedDate?: string;
}

interface Explanation {
  summary?: string;
  yieldExplanation?: string;
  fertilizerExplanation?: string;
  weatherRisk?: string;
  diseaseWatch?: string;
  nextSteps?: string[];
}

const asArray = (value: any): any[] => {
  if (Array.isArray(value)) return value;
  if (value && typeof value === 'object') {
    for (const key of ['crops', 'activities', 'history', 'scans', 'predictions', 'results', 'data', 'questions']) {
      if (Array.isArray(value[key])) return value[key];
    }
  }
  return [];
};

const cropIdOf = (c: CropItem): string => String(c._id || c.id || '');
const cropNameOf = (c: CropItem): string => c.cropName || c.name || 'Crop';
const acresOf = (c: CropItem): number => {
  const area = Number(c.area || 0);
  return c.unit === 'Hectares' ? area * 2.471 : area;
};

const fmtDate = (value?: string | null): string => {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? String(value) : formatDate(value);
};

const daysSince = (value?: string | null): number | null => {
  if (!value) return null;
  const d = new Date(value).getTime();
  if (Number.isNaN(d)) return null;
  return Math.max(0, Math.floor((Date.now() - d) / 86400000));
};

/** Backend /yield-prediction/me returns total yield as a STRING in
 *  predictedYield, e.g. "12.50 tons" — not as a totalYield number. */
const parseTotalYield = (yieldEntry: AnyObj | null, selected: CropItem | null): number | null => {
  if (!yieldEntry) return null;
  if (typeof yieldEntry.totalYield === 'number') return yieldEntry.totalYield;
  if (typeof yieldEntry.total_yield === 'number') return yieldEntry.total_yield;
  if (typeof yieldEntry.predictedYield === 'string') {
    const n = parseFloat(yieldEntry.predictedYield.replace(/[^0-9.]/g, ''));
    if (!Number.isNaN(n)) return n;
  }
  if (typeof yieldEntry.predictedYield === 'number') return yieldEntry.predictedYield;
  const perAcre = yieldEntry.yieldPerAcre ?? yieldEntry.yield_per_acre;
  if (typeof perAcre === 'number' && selected) {
    return Number((perAcre * (yieldEntry.areaAcres ?? acresOf(selected))).toFixed(2));
  }
  return null;
};

const diseaseConfidence = (d: AnyObj): string => {
  if (d.confidence === undefined || d.confidence === null || d.confidence === '') return '—';
  const n = Number(d.confidence);
  if (Number.isNaN(n)) return '—';
  return `${Math.round(n * (n <= 1 ? 100 : 1))}%`;
};

const fertilizerDetail = (p: any): string => {
  const detail = p.dose || p.quantity || p.amount || p.detail
    ? `${p.dose || p.quantity || p.amount || ''} ${p.unit || ''} ${p.detail || ''}`.trim()
    : '';
  return detail || JSON.stringify(p).slice(0, 120);
};

const escapeHtml = (value: unknown): string =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/* ------------------------------------------------------------------ */
/* PDF HTML — same letterhead / scorecards / tables as the in-app     */
/* preview and the website's print window, inline CSS, A4.            */
/* ------------------------------------------------------------------ */

interface ReportHtmlInput {
  selected: CropItem;
  profile: AnyObj | null;
  reportId: string;
  generatedAt: string;
  yieldEntry: AnyObj | null;
  yieldPerAcre: number | null;
  totalYield: number | null;
  days: number | null;
  explanation: Explanation | null;
  explainSource: string;
  activities: any[];
  completedCount: number;
  progress: number;
  weather: AnyObj | null;
  weatherTemps: number[];
  fertilizer: AnyObj | null;
  fertPlan: any[];
  disease: any[];
  market: AnyObj | null;
}

function buildReportHtml(d: ReportHtmlInput): string {
  const e = escapeHtml;
  const name = cropNameOf(d.selected);
  const farmer = d.profile?.user?.name || d.profile?.name || 'Farmer';
  const place = [d.profile?.district, d.profile?.state].filter(Boolean).join(', ');
  const acres = acresOf(d.selected).toFixed(2);
  const npkMax = Math.max(1, Number(d.selected.nitrogen || 0), Number(d.selected.phosphorus || 0), Number(d.selected.potassium || 0));
  const npkBar = (label: string, value: number, color: string) =>
    `<div class="bar-row"><span class="bar-label">${label}</span><div class="bar-track"><div class="bar-fill" style="width:${Math.min(100, (value / npkMax) * 100)}%;background:${color}"></div></div><span class="bar-value">${value}</span></div>`;
  const tempMax = Math.max(1, ...d.weatherTemps);
  const tempBars = d.weatherTemps.map((t, i) =>
    `<div class="bar-row"><span class="bar-label">Day ${i + 1}</span><div class="bar-track"><div class="bar-fill" style="width:${Math.min(100, (Math.round(t) / tempMax) * 100)}%;background:#0284C7"></div></div><span class="bar-value">${Math.round(t)}</span></div>`).join('');
  const aiBlock = (title: string, text?: string) =>
    `<div><h4>${title}</h4><p>${e(text || '—')}</p></div>`;
  const marketPrice = d.market ? (d.market.price ?? d.market.averagePrice ?? d.market.modalPrice ?? d.market.currentPrice ?? null) : null;
  const yieldArea = d.yieldEntry ? (d.yieldEntry.areaAcres ?? Number(acres)) : null;
  const yieldGrowth = d.yieldEntry ? (d.yieldEntry.growthProgress ?? d.progress) : null;

  return `<!doctype html><html><head><meta charset="utf-8"><title>FarmAssist-${e(name)}-Report</title><style>
    * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; box-sizing: border-box; }
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #111827; background: #fff; }
    .letterhead { display: flex; justify-content: space-between; align-items: center; gap: 16px; background: linear-gradient(135deg, #0F4A1E, #16A34A); color: #fff; padding: 20px 24px; }
    .brand { font-size: 26px; font-weight: 800; }
    .letterhead-right { display: flex; flex-direction: column; text-align: right; font-size: 13px; }
    .letterhead-right strong { font-size: 16px; }
    .head { display: flex; justify-content: space-between; gap: 16px; padding: 22px 24px 0; }
    .head h2 { margin: 0 0 4px; font-size: 26px; color: #0F4A1E; }
    .head p { margin: 0; color: #6B7280; }
    .head-date { text-align: right; color: #6B7280; font-size: 13px; }
    .scorecards { display: grid; grid-template-columns: repeat(5, 1fr); gap: 12px; padding: 20px 24px 0; }
    .score { background: #F0FDF4; border: 1px solid #BBF7D0; border-radius: 12px; padding: 12px; display: flex; flex-direction: column; gap: 4px; }
    .score:nth-child(2) { background: #EFF6FF; border-color: #BFDBFE; }
    .score:nth-child(3) { background: #FFFBEB; border-color: #FDE68A; }
    .score:nth-child(4) { background: #F5F3FF; border-color: #DDD6FE; }
    .score:nth-child(5) { background: #FEF2F2; border-color: #FECACA; }
    .score span { font-size: 12px; color: #6B7280; text-transform: uppercase; }
    .score strong { font-size: 16px; color: #0F4A1E; }
    .section { padding: 20px 24px 0; }
    .section h3 { margin: 0 0 12px; font-size: 19px; color: #0F4A1E; border-bottom: 2px solid #DCFCE7; padding-bottom: 6px; }
    .section h4 { margin: 14px 0 8px; }
    table { width: 100%; border-collapse: collapse; font-size: 14px; }
    th, td { border: 1px solid #E5E7EB; padding: 8px 10px; text-align: left; }
    th { background: #F9FAFB; }
    thead { display: table-header-group; }
    tr { break-inside: avoid; }
    .chart-block { background: #F9FAFB; border: 1px solid #E5E7EB; border-radius: 12px; padding: 14px; margin-top: 14px; break-inside: avoid; }
    .muted { color: #6B7280; }
    .bar-row { display: grid; grid-template-columns: 110px 1fr 44px; gap: 10px; align-items: center; font-size: 14px; margin: 10px 0; }
    .bar-track { height: 14px; background: #E5E7EB; border-radius: 999px; overflow: hidden; }
    .bar-fill { height: 100%; border-radius: 999px; }
    .bar-value { text-align: right; font-weight: 700; }
    .ai { background: #FFFBEB; border: 1px solid #FDE68A; border-radius: 14px; padding: 16px; }
    .ai-summary { font-size: 16px; line-height: 1.55; }
    .ai-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
    .ai-grid p { color: #374151; line-height: 1.5; }
    .steps { line-height: 1.6; padding-left: 4px; list-style: none; }
    .footer { border-top: 2px solid #0F4A1E; margin: 22px 24px 24px; padding-top: 12px; color: #6B7280; font-size: 13px; line-height: 1.5; break-inside: avoid; }
    @page { size: A4; margin: 10mm; }
  </style></head><body>
  <header class="letterhead"><div class="brand">🌾 FarmAssist</div><div class="letterhead-right"><strong>Crop Intelligence Report</strong><span>Report ${e(d.reportId)}</span></div></header>
  <div class="head"><div><h2>${e(name)} Report</h2><p>${e(farmer)}${place ? ` · ${e(place)}` : ''}</p></div><div class="head-date">Generated<br><strong>${e(fmtDate(d.generatedAt))}</strong></div></div>
  <div class="scorecards">
    <div class="score"><span>Stage</span><strong>${e(d.selected.currentStage || '—')}</strong></div>
    <div class="score"><span>Area</span><strong>${e(d.selected.area ?? '—')} ${e(d.selected.unit || 'Acres')}</strong></div>
    <div class="score"><span>Days since sowing</span><strong>${d.days ?? '—'}</strong></div>
    <div class="score"><span>Predicted yield / acre</span><strong>${d.yieldPerAcre ? `${d.yieldPerAcre} tons` : '—'}</strong></div>
    <div class="score"><span>Total predicted yield</span><strong>${d.totalYield ? `${d.totalYield} tons` : '—'}</strong></div>
  </div>
  <section class="section"><h3>🌱 Crop details &amp; history</h3>
    <table><tbody>
      <tr><td>Crop</td><td>${e(name)}</td><td>Status</td><td>${e(d.selected.status || 'Active')}</td></tr>
      <tr><td>Sowing date</td><td>${e(fmtDate(d.selected.plantedDate))}</td><td>Harvest date</td><td>${e(fmtDate(d.selected.harvestedDate))}</td></tr>
      <tr><td>Soil type</td><td>${e(d.selected.soilType || '—')}</td><td>Temperature</td><td>${d.selected.temperature ?? '—'}°C</td></tr>
      <tr><td>Nitrogen / Phosphorus / Potassium</td><td colspan="3">${d.selected.nitrogen ?? '—'} / ${d.selected.phosphorus ?? '—'} / ${d.selected.potassium ?? '—'} kg/ha</td></tr>
    </tbody></table>
    <div class="chart-block"><h4>Soil nutrients (N / P / K)</h4>
      ${npkBar('Nitrogen', Number(d.selected.nitrogen || 0), '#16A34A')}
      ${npkBar('Phosphorus', Number(d.selected.phosphorus || 0), '#2563EB')}
      ${npkBar('Potassium', Number(d.selected.potassium || 0), '#CA8A04')}
      <p class="muted">Values are the soil NPK stored for this crop. Fertilizer doses in this report are calculated from these values and the crop stage.</p>
    </div>
  </section>
  <section class="section"><h3>🤖 Explainable AI insights</h3>
    ${d.explanation ? `<div class="ai"><p class="ai-summary">${e(d.explanation.summary || '')}</p><div class="ai-grid">${aiBlock('Why this yield?', d.explanation.yieldExplanation)}${aiBlock('Why this fertilizer?', d.explanation.fertilizerExplanation)}${aiBlock('Weather risk', d.explanation.weatherRisk)}${aiBlock('Disease watch', d.explanation.diseaseWatch)}</div><h4>Recommended next steps</h4><ul class="steps">${(d.explanation.nextSteps || []).map((s) => `<li>☐ ${e(s)}</li>`).join('')}</ul><p>Explanation source: ${d.explainSource === 'gemini' ? 'Gemini AI' : 'Local crop-data summary'}</p></div>` : '<p class="muted">Explanation not available yet.</p>'}
    ${d.explainSource === 'local' ? '<p class="muted">AI explanation is not active yet — add GEMINI_API_KEY to backend/.env to enable Gemini. The report still uses your crop data.</p>' : ''}
  </section>
  <section class="section"><h3>📈 Yield prediction</h3>
    ${d.yieldEntry ? `<div class="scorecards" style="padding:0">
      <div class="score"><span>Yield / acre</span><strong>${d.yieldPerAcre ? `${d.yieldPerAcre} tons` : '—'}</strong></div>
      <div class="score"><span>Total predicted yield</span><strong>${d.totalYield ? `${d.totalYield} tons` : '—'}</strong></div>
      <div class="score"><span>Area</span><strong>${yieldArea ?? '—'} acres</strong></div>
      <div class="score"><span>Growth progress</span><strong>${yieldGrowth ?? '—'}%</strong></div>
      <div class="score"><span>Expected harvest</span><strong>${e(d.yieldEntry.harvestDate || '—')}</strong></div>
    </div>
    <table style="margin-top:14px"><tbody>
      <tr><td>Quality score</td><td>${e(d.yieldEntry.qualityScore ?? '—')}</td><td>Soil health</td><td>${d.yieldEntry.detailedAnalysis?.soilHealth != null ? `${d.yieldEntry.detailedAnalysis.soilHealth}%` : '—'}</td></tr>
      <tr><td>Water status</td><td>${d.yieldEntry.detailedAnalysis?.waterStatus != null ? `${d.yieldEntry.detailedAnalysis.waterStatus}%` : '—'}</td><td>Pest risk</td><td>${e(d.yieldEntry.detailedAnalysis?.pestRisk ?? '—')}</td></tr>
      <tr><td>Weather impact</td><td colspan="3">${e(d.yieldEntry.detailedAnalysis?.weatherImpact ?? '—')}</td></tr>
    </tbody></table>
    ${Array.isArray(d.yieldEntry.detailedAnalysis?.recommendations) && d.yieldEntry.detailedAnalysis.recommendations.length > 0 ? `<h4>Yield recommendations</h4><ul>${d.yieldEntry.detailedAnalysis.recommendations.map((r: string) => `<li>${e(r)}</li>`).join('')}</ul>` : ''}
    <p class="muted">Total predicted yield = yield per acre × area in acres. This is the backend's own prediction for this crop, shown here in full so it cannot be missed.</p>`
    : '<p class="muted">No yield prediction is available for this crop. Yield predictions are only returned for active crops — completed crops have no entry in /yield-prediction/me.</p>'}
  </section>
  <section class="section"><h3>📅 Crop calendar progress</h3>
    <p>${d.completedCount} of ${d.activities.length} tasks completed (${d.progress}%). Upcoming tasks are listed below — overdue tasks need attention first.</p>
    ${d.activities.length ? `<table><thead><tr><th>Task</th><th>Stage</th><th>Date</th><th>Status</th></tr></thead><tbody>${d.activities.slice(0, 12).map((a: AnyObj) => `<tr><td>${e(a.label || a.activityType || a.type || 'Task')}</td><td>${e(a.stage || '—')}</td><td>${e(fmtDate(a.scheduledDate || a.date))}</td><td>${e(a.status || 'pending')}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No calendar tasks found for this crop. Generate a schedule from the Crop Calendar page.</p>'}
  </section>
  <section class="section"><h3>🌦️ Weather</h3>
    ${d.weather ? `<p><strong>${e(d.weather.location || 'Local forecast')}</strong>${d.weather.current ? ` — ${Math.round(d.weather.current.temperature)}°C, humidity ${Math.round(d.weather.current.humidity)}%, wind ${Math.round(d.weather.current.windspeed)} km/h` : ''}</p>${tempBars ? `<div class="chart-block"><h4>Next 7 days — maximum temperature (°C)</h4>${tempBars}</div>` : ''}${(d.weather.alerts || []).length > 0 ? `<ul>${d.weather.alerts.map((a: AnyObj) => `<li><strong>${e(a.title || 'Alert')}:</strong> ${e(a.description || '')}</li>`).join('')}</ul>` : ''}` : '<p class="muted">Weather data is not available right now.</p>'}
  </section>
  <section class="section"><h3>🧪 Fertilizer plan</h3>
    ${d.fertilizer ? `<p class="muted">Calculated for ${e(name)} at ${e(d.selected.currentStage || 'current')} stage, ${acres} acres. Soil pH is taken as 6.5 when no soil test pH is stored for this crop.</p>${d.fertPlan.length ? `<table><thead><tr><th>Item</th><th>Detail</th></tr></thead><tbody>${d.fertPlan.slice(0, 12).map((p: any, i: number) => `<tr><td>${e(p.name || p.fertilizer || p.product || `Item ${i + 1}`)}</td><td>${e(fertilizerDetail(p))}</td></tr>`).join('')}</tbody></table>` : `<p>${e(d.fertilizer.summary || d.fertilizer.message || 'Fertilizer plan details are available in the Fertilizer section of the app.')}</p>`}` : '<p class="muted">Fertilizer plan is not available right now.</p>'}
  </section>
  <section class="section"><h3>🩺 Disease history</h3>
    ${d.disease.length ? `<table><thead><tr><th>Disease</th><th>Severity</th><th>Confidence</th><th>Date</th></tr></thead><tbody>${d.disease.slice(0, 8).map((x: AnyObj) => `<tr><td>${e(x.disease || x.name || '—')}</td><td>${e(x.severity || '—')}</td><td>${diseaseConfidence(x)}</td><td>${e(fmtDate(x.createdAt || x.date))}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No disease scans recorded for this crop.</p>'}
  </section>
  <section class="section"><h3>💰 Market snapshot</h3>
    ${d.market ? `<p>Latest available market information for ${e(name)} is shown in the Market Prices section.${marketPrice !== null ? ` Latest price: ${e(marketPrice)} ${e(d.market.unit || 'per quintal')}.` : ''}${d.market.source ? ` Source: ${e(d.market.source)}.` : ''}${Array.isArray(d.market.mandis) ? ` ${d.market.mandis.length} mandis.` : ''}</p>` : '<p class="muted">Market data is not available right now.</p>'}
  </section>
  <footer class="footer">
    <p><strong>Disclaimer:</strong> Yield and fertilizer figures are estimates based on the stored crop record, weather data, and available models. They are not guarantees. For major decisions, confirm with a local agronomist or agriculture officer.</p>
    <p>FarmAssist · ${e(d.reportId)} · Generated ${e(fmtDate(d.generatedAt))}</p>
  </footer>
</body></html>`;
}

/* ------------------------------------------------------------------ */
/* Small in-app report pieces                                        */
/* ------------------------------------------------------------------ */

function SectionTitle({ children }: { children: string }) {
  return <Text style={s.secTitle}>{children}</Text>;
}

function KvRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={s.kvRow}>
      <Text style={s.kvLabel}>{label}</Text>
      <Text style={s.kvValue}>{value}</Text>
    </View>
  );
}

function BarRow({ label, value, max, color }: { label: string; value: number; max: number; color: string }) {
  const pct = Math.min(100, (value / Math.max(1, max)) * 100);
  return (
    <View style={s.barRow}>
      <Text style={s.barLabel}>{label}</Text>
      <View style={s.barTrack}>
        <View style={[s.barFill, { width: `${pct}%`, backgroundColor: color }]} />
      </View>
      <Text style={s.barValue}>{value}</Text>
    </View>
  );
}

function ScoreCard({ label, value, bg, border }: { label: string; value: string; bg: string; border: string }) {
  return (
    <View style={[s.score, { backgroundColor: bg, borderColor: border }]}>
      <Text style={s.scoreLabel}>{label}</Text>
      <Text style={s.scoreValue}>{value}</Text>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Screen                                                              */
/* ------------------------------------------------------------------ */

export default function CropReports() {
  const router = useRouter();
  const [crops, setCrops] = useState<CropItem[]>([]);
  const [profile, setProfile] = useState<AnyObj | null>(null);
  const [selectedId, setSelectedId] = useState('');
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [reportLoading, setReportLoading] = useState(false);
  const [reportError, setReportError] = useState('');
  const [weather, setWeather] = useState<AnyObj | null>(null);
  const [yieldEntry, setYieldEntry] = useState<AnyObj | null>(null);
  const [fertilizer, setFertilizer] = useState<AnyObj | null>(null);
  const [activities, setActivities] = useState<any[]>([]);
  const [disease, setDisease] = useState<any[]>([]);
  const [market, setMarket] = useState<AnyObj | null>(null);
  const [explanation, setExplanation] = useState<Explanation | null>(null);
  const [explainSource, setExplainSource] = useState('');
  const [generatedAt, setGeneratedAt] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [pdfError, setPdfError] = useState('');

  const selected = useMemo(() => crops.find((c) => cropIdOf(c) === selectedId) || null, [crops, selectedId]);

  const loadList = useCallback(async () => {
    setListLoading(true);
    setListError('');
    try {
      const [cropRes, profileRes] = await Promise.allSettled([API.get('/crops/my'), API.get('/profile')]);
      if (cropRes.status === 'fulfilled') {
        const list = asArray(cropRes.value.data);
        setCrops(list);
        if (list.length > 0) setSelectedId((prev) => prev || cropIdOf(list[0]));
      } else {
        setListError(apiError(cropRes.reason, 'Could not load your crops.'));
      }
      if (profileRes.status === 'fulfilled') {
        const data = profileRes.value.data || {};
        setProfile({ ...(data.profile || data), user: data.user || data.profile?.user || null });
      }
    } catch (e) {
      setListError(apiError(e, 'Could not load your crops.'));
    } finally {
      setListLoading(false);
    }
  }, []);

  useEffect(() => { loadList(); }, [loadList]);

  const loadReport = useCallback(async (crop: CropItem) => {
    const id = cropIdOf(crop);
    if (!id) return;
    setReportLoading(true);
    setReportError('');
    setExplanation(null);
    setExplainSource('');
    const acres = acresOf(crop);
    const name = cropNameOf(crop);
    const [wx, yd, ft, cal, dis, mk] = await Promise.allSettled([
      API.get('/weather'),
      API.get('/yield-prediction/me'),
      API.post('/fertilizers/recommend', {
        crop: name,
        stage: crop.currentStage || 'Vegetative',
        actual_n: Number(crop.nitrogen || 0),
        actual_p: Number(crop.phosphorus || 0),
        actual_k: Number(crop.potassium || 0),
        actual_ph: 6.5,
        acres,
      }),
      API.get(`/crop-calendar/schedule/${id}`),
      API.get('/disease/history'),
      API.get('/market', { params: { crop: name } }),
    ]);
    const wxData = wx.status === 'fulfilled' ? wx.value.data : null;
    setWeather(wxData);
    let ydEntry: AnyObj | null = null;
    if (yd.status === 'fulfilled') {
      const entries = asArray(yd.value.data);
      const single = !entries.length && yd.value.data && typeof yd.value.data === 'object' ? [yd.value.data] : entries;
      // NOTE: do not fall back to single[0] — that would show another
      // crop's yield when this crop has no yield entry (e.g. completed crops,
      // which /yield-prediction/me does not return).
      ydEntry = single.find((e: AnyObj) => String(e.cropId || e.id || e._id || '') === id)
        || single.find((e: AnyObj) => (e.cropName || e.crop || e.name || '') === name)
        || null;
    }
    setYieldEntry(ydEntry);
    const ftData = ft.status === 'fulfilled' ? ft.value.data : null;
    setFertilizer(ftData);
    const acts = cal.status === 'fulfilled' ? asArray(cal.value.data) : [];
    setActivities(acts);
    const scans = dis.status === 'fulfilled' ? asArray(dis.value.data) : [];
    setDisease(scans.filter((s: AnyObj) => !s.crop || String(s.crop).toLowerCase() === name.toLowerCase()));
    const mkData = mk.status === 'fulfilled' ? mk.value.data : null;
    setMarket(mkData);

    const completed = acts.filter((a: AnyObj) => String(a.status || '').toLowerCase() === 'completed').length;
    const upcoming = acts.filter((a: AnyObj) => String(a.status || '').toLowerCase() !== 'completed').slice(0, 6);
    const farmer = profile ? { name: profile.user?.name || profile.name || '', state: profile.state || '', district: profile.district || '', farmArea: profile.farmArea || '' } : null;
    const marketSummary = mkData ? {
      price: mkData.price ?? mkData.averagePrice ?? mkData.modalPrice ?? mkData.currentPrice ?? null,
      unit: mkData.unit || 'per quintal',
      source: mkData.source || null,
      mandis: Array.isArray(mkData.mandis) ? mkData.mandis.length : null,
    } : null;
    try {
      const res = await API.post(`/reports/crop/${id}/explain`, {
        farmer,
        weather: wxData ? { location: wxData.location || '', summary: wxData.summary || '', current: wxData.current || null, alerts: wxData.alerts || [] } : null,
        yield: ydEntry,
        fertilizer: ftData,
        calendar: { total: acts.length, completed, pending: acts.length - completed, upcoming },
        disease: scans.filter((s: AnyObj) => !s.crop || String(s.crop).toLowerCase() === name.toLowerCase()).slice(0, 5),
        market: marketSummary,
      });
      setExplanation(res.data?.explanation || null);
      setExplainSource(res.data?.source || '');
      setGeneratedAt(res.data?.generatedAt || new Date().toISOString());
    } catch (e) {
      setReportError(apiError(e, 'Report data loaded, but the explanation could not be generated.'));
      setGeneratedAt(new Date().toISOString());
    } finally {
      setReportLoading(false);
    }
  }, [profile]);

  useEffect(() => {
    if (selected) loadReport(selected);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  const completedCount = activities.filter((a) => String(a.status || '').toLowerCase() === 'completed').length;
  const progress = activities.length ? Math.round((completedCount / activities.length) * 100) : 0;
  const reportId = selected ? `FA-${new Date().getFullYear()}-${cropIdOf(selected).slice(-6).toUpperCase()}` : '';
  const weatherDaily = weather?.daily || {};
  const weatherTemps: number[] = Array.isArray(weatherDaily.temperature_2m_max) ? weatherDaily.temperature_2m_max.slice(0, 7) : [];
  const fertPlan: any[] = fertilizer ? asArray(fertilizer.plan || fertilizer.products || fertilizer.recommendations || fertilizer) : [];
  const yieldPerAcre = yieldEntry?.yieldPerAcre ?? yieldEntry?.yield_per_acre ?? null;
  const totalYield = parseTotalYield(yieldEntry, selected);
  const days = selected ? daysSince(selected.plantedDate) : null;
  const marketPrice = market ? (market.price ?? market.averagePrice ?? market.modalPrice ?? market.currentPrice ?? null) : null;
  const npkMax = selected ? Math.max(1, Number(selected.nitrogen || 0), Number(selected.phosphorus || 0), Number(selected.potassium || 0)) : 1;
  const tempMax = Math.max(1, ...weatherTemps);
  const fileName = selected ? `FarmAssist-${cropNameOf(selected)}-Report` : 'FarmAssist-Report';
  const go = (url: string) => router.push(url as never);

  const handleDownload = async () => {
    if (!selected || downloading) return;
    setDownloading(true);
    setPdfError('');
    try {
      const html = buildReportHtml({
        selected, profile, reportId, generatedAt, yieldEntry, yieldPerAcre, totalYield,
        days, explanation, explainSource, activities, completedCount, progress,
        weather, weatherTemps, fertilizer, fertPlan, disease, market,
      });
      const { uri } = await Print.printToFileAsync({ html, width: 595, height: 842 });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: `${fileName}.pdf` });
      } else {
        setPdfError('Sharing is not available on this device, so the PDF could not be opened.');
      }
    } catch (e) {
      setPdfError(apiError(e, 'Could not generate the PDF. Please try again.'));
    } finally {
      setDownloading(false);
    }
  };

  if (listLoading && !crops.length) {
    return (
      <View style={styles.page}>
        <PageHeader title="Crop Reports" subtitle="Pick a crop, review its full story, and download a professional report." />
        <Loading text="Loading your crops…" />
      </View>
    );
  }

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.scrollContent}>
      <PageHeader title="Crop Reports" subtitle="Pick a crop, review its full story, and download a professional report." />

      {listError ? <ErrorCard message={listError} onRetry={loadList} /> : null}
      {!listLoading && !crops.length && !listError ? (
        <View>
          <EmptyState icon="📄" text="No crops yet. Add a crop first, then come back here for its report." />
          <Pressable style={styles.primaryButton} onPress={() => go('/(tabs)/add-crop')}>
            <Text style={styles.primaryButtonText}>Add a crop</Text>
          </Pressable>
        </View>
      ) : null}

      {crops.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.chipScroll} contentContainerStyle={s.chipRow}>
          {crops.map((c) => {
            const active = cropIdOf(c) === selectedId;
            return (
              <Pressable key={cropIdOf(c)} onPress={() => setSelectedId(cropIdOf(c))} style={[s.chip, active && s.chipActive]}>
                <Text style={s.chipEmoji}>🌱</Text>
                <View>
                  <Text style={[s.chipName, active && s.chipNameActive]}>{cropNameOf(c)}</Text>
                  <Text style={styles.mutedText}>{c.currentStage || '—'} · {c.area} {c.unit || 'Acres'}</Text>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      {selected ? (
        <View style={s.report}>
          <View style={s.letterhead}>
            <Text style={s.brand}>🌾 FarmAssist</Text>
            <View style={s.letterheadRight}>
              <Text style={s.letterheadTitle}>Crop Intelligence Report</Text>
              <Text style={s.letterheadSub}>Report {reportId}</Text>
            </View>
          </View>
          <View style={s.reportBody}>
            <View style={s.reportHead}>
              <View style={s.flex1}>
                <Text style={s.reportTitle}>{cropNameOf(selected)} Report</Text>
                <Text style={styles.mutedText}>
                  {profile?.user?.name || profile?.name || 'Farmer'}
                  {profile?.district ? ` · ${profile.district}` : ''}
                  {profile?.state ? `, ${profile.state}` : ''}
                </Text>
              </View>
              <View style={s.dateBox}>
                <Text style={styles.mutedText}>Generated</Text>
                <Text style={s.dateVal}>{fmtDate(generatedAt || new Date().toISOString())}</Text>
              </View>
            </View>

            <Pressable style={[styles.primaryButton, (reportLoading || downloading) && styles.primaryButtonDisabled]} onPress={handleDownload} disabled={reportLoading || downloading}>
              <Text style={styles.primaryButtonText}>{downloading ? 'Generating PDF…' : '⬇ Download PDF'}</Text>
            </Pressable>
            <Pressable style={styles.secondaryButton} onPress={() => loadReport(selected)} disabled={reportLoading}>
              <Text style={styles.secondaryButtonText}>↻ Regenerate</Text>
            </Pressable>
            {pdfError ? <ErrorCard message={pdfError} /> : null}
            {reportLoading ? (
              <View style={s.inlineLoading}>
                <ActivityIndicator size="small" color={colors.greenMid} />
                <Text style={styles.mutedText}>Generating your report…</Text>
              </View>
            ) : null}
            {reportError ? <ErrorCard message={reportError} onRetry={() => loadReport(selected)} /> : null}
            {explainSource === 'local' ? (
              <View style={styles.infoBox}>
                <Text style={styles.infoText}>AI explanation is not active yet — add GEMINI_API_KEY to backend/.env to enable Gemini. The report below still uses your crop data.</Text>
              </View>
            ) : null}

            <View style={s.scores}>
              <ScoreCard label="Stage" value={selected.currentStage || '—'} bg="#F0FDF4" border="#BBF7D0" />
              <ScoreCard label="Area" value={`${selected.area} ${selected.unit || 'Acres'}`} bg="#EFF6FF" border="#BFDBFE" />
              <ScoreCard label="Days since sowing" value={days !== null ? String(days) : '—'} bg="#FFFBEB" border="#FDE68A" />
              <ScoreCard label="Predicted yield / acre" value={yieldPerAcre ? `${yieldPerAcre} tons` : '—'} bg="#F5F3FF" border="#DDD6FE" />
              <ScoreCard label="Total predicted yield" value={totalYield ? `${totalYield} tons` : '—'} bg="#FEF2F2" border="#FECACA" />
            </View>

            <SectionTitle>🌱 Crop details &amp; history</SectionTitle>
            <View style={s.table}>
              <KvRow label="Crop" value={cropNameOf(selected)} />
              <KvRow label="Status" value={selected.status || 'Active'} />
              <KvRow label="Sowing date" value={fmtDate(selected.plantedDate)} />
              <KvRow label="Harvest date" value={fmtDate(selected.harvestedDate)} />
              <KvRow label="Soil type" value={selected.soilType || '—'} />
              <KvRow label="Temperature" value={`${selected.temperature ?? '—'}°C`} />
              <KvRow label="Nitrogen / Phosphorus / Potassium" value={`${selected.nitrogen ?? '—'} / ${selected.phosphorus ?? '—'} / ${selected.potassium ?? '—'} kg/ha`} />
            </View>
            <View style={s.chartBlock}>
              <Text style={s.chartTitle}>Soil nutrients (N / P / K)</Text>
              <BarRow label="Nitrogen" value={Number(selected.nitrogen || 0)} max={npkMax} color="#16A34A" />
              <BarRow label="Phosphorus" value={Number(selected.phosphorus || 0)} max={npkMax} color="#2563EB" />
              <BarRow label="Potassium" value={Number(selected.potassium || 0)} max={npkMax} color="#CA8A04" />
              <Text style={styles.mutedText}>Values are the soil NPK stored for this crop. Fertilizer doses in this report are calculated from these values and the crop stage.</Text>
            </View>

            <SectionTitle>🤖 Explainable AI insights</SectionTitle>
            {!explanation && !reportLoading ? (
              <Text style={styles.mutedText}>Explanation not available yet. Press Regenerate to try again.</Text>
            ) : null}
            {explanation ? (
              <View style={s.aiBox}>
                <Text style={s.aiSummary}>{explanation.summary}</Text>
                <Text style={s.aiHead}>Why this yield?</Text>
                <Text style={s.aiText}>{explanation.yieldExplanation}</Text>
                <Text style={s.aiHead}>Why this fertilizer?</Text>
                <Text style={s.aiText}>{explanation.fertilizerExplanation}</Text>
                <Text style={s.aiHead}>Weather risk</Text>
                <Text style={s.aiText}>{explanation.weatherRisk}</Text>
                <Text style={s.aiHead}>Disease watch</Text>
                <Text style={s.aiText}>{explanation.diseaseWatch}</Text>
                <Text style={s.aiHead}>Recommended next steps</Text>
                {(explanation.nextSteps || []).map((step, i) => (
                  <Text key={i} style={s.aiText}>☐ {step}</Text>
                ))}
                <Text style={styles.mutedText}>Explanation source: {explainSource === 'gemini' ? 'Gemini AI' : 'Local crop-data summary'}</Text>
              </View>
            ) : null}

            <SectionTitle>📈 Yield prediction</SectionTitle>
            {yieldEntry ? (
              <View>
                <View style={s.scores}>
                  <ScoreCard label="Yield / acre" value={yieldPerAcre ? `${yieldPerAcre} tons` : '—'} bg="#F0FDF4" border="#BBF7D0" />
                  <ScoreCard label="Total predicted yield" value={totalYield ? `${totalYield} tons` : '—'} bg="#EFF6FF" border="#BFDBFE" />
                  <ScoreCard label="Area" value={`${yieldEntry.areaAcres ?? acresOf(selected).toFixed(2)} acres`} bg="#FFFBEB" border="#FDE68A" />
                  <ScoreCard label="Growth progress" value={`${yieldEntry.growthProgress ?? progress}%`} bg="#F5F3FF" border="#DDD6FE" />
                  <ScoreCard label="Expected harvest" value={yieldEntry.harvestDate || '—'} bg="#FEF2F2" border="#FECACA" />
                </View>
                <View style={s.table}>
                  <KvRow label="Quality score" value={String(yieldEntry.qualityScore ?? '—')} />
                  <KvRow label="Soil health" value={yieldEntry.detailedAnalysis?.soilHealth != null ? `${yieldEntry.detailedAnalysis.soilHealth}%` : '—'} />
                  <KvRow label="Water status" value={yieldEntry.detailedAnalysis?.waterStatus != null ? `${yieldEntry.detailedAnalysis.waterStatus}%` : '—'} />
                  <KvRow label="Pest risk" value={String(yieldEntry.detailedAnalysis?.pestRisk ?? '—')} />
                  <KvRow label="Weather impact" value={String(yieldEntry.detailedAnalysis?.weatherImpact ?? '—')} />
                </View>
                {Array.isArray(yieldEntry.detailedAnalysis?.recommendations) && yieldEntry.detailedAnalysis.recommendations.length > 0 ? (
                  <View>
                    <Text style={s.aiHead}>Yield recommendations</Text>
                    {yieldEntry.detailedAnalysis.recommendations.map((r: string, i: number) => (
                      <Text key={i} style={s.aiText}>• {r}</Text>
                    ))}
                  </View>
                ) : null}
                <Text style={styles.mutedText}>Total predicted yield = yield per acre × area in acres. This is the backend's own prediction for this crop, shown here in full so it cannot be missed.</Text>
              </View>
            ) : (
              <Text style={styles.mutedText}>No yield prediction is available for this crop. Yield predictions are only returned for active crops — completed crops have no entry in /yield-prediction/me.</Text>
            )}

            <SectionTitle>📅 Crop calendar progress</SectionTitle>
            <View style={s.progressRow}>
              <View style={s.progressTextWrap}>
                <Text style={s.progressPct}>{progress}%</Text>
                <Text style={styles.mutedText}>tasks done</Text>
              </View>
              <View style={s.barTrack}><View style={[s.barFill, { width: `${progress}%`, backgroundColor: colors.greenMid }]} /></View>
            </View>
            <Text style={styles.mutedText}>{completedCount} of {activities.length} tasks completed. Upcoming tasks are listed below — overdue tasks need attention first.</Text>
            {activities.length ? (
              <View style={s.table}>
                <View style={[s.tr, s.trHead]}>
                  <Text style={[s.td, s.th, { flex: 2 }]}>Task</Text>
                  <Text style={[s.td, s.th]}>Stage</Text>
                  <Text style={[s.td, s.th]}>Date</Text>
                  <Text style={[s.td, s.th]}>Status</Text>
                </View>
                {activities.slice(0, 12).map((a: AnyObj, i: number) => (
                  <View key={a._id || a.id || i} style={s.tr}>
                    <Text style={[s.td, { flex: 2 }]}>{a.label || a.activityType || a.type || 'Task'}</Text>
                    <Text style={s.td}>{a.stage || '—'}</Text>
                    <Text style={s.td}>{fmtDate(a.scheduledDate || a.date)}</Text>
                    <Text style={s.td}>{a.status || 'pending'}</Text>
                  </View>
                ))}
              </View>
            ) : (
              <Text style={styles.mutedText}>No calendar tasks found for this crop. Generate a schedule from the Crop Calendar page.</Text>
            )}

            <SectionTitle>🌦️ Weather</SectionTitle>
            {weather ? (
              <View>
                <Text style={s.bodyText}>
                  <Text style={s.bold}>{weather.location || 'Local forecast'}</Text>
                  {weather.current ? ` — ${Math.round(weather.current.temperature)}°C, humidity ${Math.round(weather.current.humidity)}%, wind ${Math.round(weather.current.windspeed)} km/h` : ''}
                </Text>
                {weatherTemps.length > 0 ? (
                  <View style={s.chartBlock}>
                    <Text style={s.chartTitle}>Next 7 days — maximum temperature (°C)</Text>
                    {weatherTemps.map((t, i) => (
                      <BarRow key={i} label={`Day ${i + 1}`} value={Math.round(t)} max={tempMax} color="#0284C7" />
                    ))}
                  </View>
                ) : null}
                {(weather.alerts || []).map((a: AnyObj, i: number) => (
                  <Text key={i} style={s.bodyText}><Text style={s.bold}>{a.title || 'Alert'}:</Text> {a.description || ''}</Text>
                ))}
              </View>
            ) : (
              <Text style={styles.mutedText}>Weather data is not available right now.</Text>
            )}

            <SectionTitle>🧪 Fertilizer plan</SectionTitle>
            {fertilizer ? (
              <View>
                <Text style={styles.mutedText}>Calculated for {cropNameOf(selected)} at {selected.currentStage || 'current'} stage, {acresOf(selected).toFixed(2)} acres. Soil pH is taken as 6.5 when no soil test pH is stored for this crop.</Text>
                {fertPlan.length ? (
                  <View style={s.table}>
                    <View style={[s.tr, s.trHead]}>
                      <Text style={[s.td, s.th, { flex: 1 }]}>Item</Text>
                      <Text style={[s.td, s.th, { flex: 2 }]}>Detail</Text>
                    </View>
                    {fertPlan.slice(0, 12).map((p: any, i: number) => (
                      <View key={i} style={s.tr}>
                        <Text style={[s.td, { flex: 1 }]}>{p.name || p.fertilizer || p.product || `Item ${i + 1}`}</Text>
                        <Text style={[s.td, { flex: 2 }]}>{fertilizerDetail(p)}</Text>
                      </View>
                    ))}
                  </View>
                ) : (
                  <Text style={s.bodyText}>{fertilizer.summary || fertilizer.message || 'Fertilizer plan details are available in the Fertilizer section of the app.'}</Text>
                )}
              </View>
            ) : (
              <Text style={styles.mutedText}>Fertilizer plan is not available right now.</Text>
            )}

            <SectionTitle>🩺 Disease history</SectionTitle>
            {disease.length ? (
              <View style={s.table}>
                <View style={[s.tr, s.trHead]}>
                  <Text style={[s.td, s.th, { flex: 2 }]}>Disease</Text>
                  <Text style={[s.td, s.th]}>Severity</Text>
                  <Text style={[s.td, s.th]}>Confidence</Text>
                  <Text style={[s.td, s.th]}>Date</Text>
                </View>
                {disease.slice(0, 8).map((d: AnyObj, i: number) => (
                  <View key={d._id || i} style={s.tr}>
                    <Text style={[s.td, { flex: 2 }]}>{d.disease || d.name || '—'}</Text>
                    <Text style={s.td}>{d.severity || '—'}</Text>
                    <Text style={s.td}>{diseaseConfidence(d)}</Text>
                    <Text style={s.td}>{fmtDate(d.createdAt || d.date)}</Text>
                  </View>
                ))}
              </View>
            ) : (
              <Text style={styles.mutedText}>No disease scans recorded for this crop.</Text>
            )}

            <SectionTitle>💰 Market snapshot</SectionTitle>
            {market ? (
              <View>
                <Text style={s.bodyText}>Latest available market information for {cropNameOf(selected)} is shown in the Market Prices section.{marketPrice !== null ? ` Latest price: ${marketPrice} ${market.unit || 'per quintal'}.` : ''}{market.source ? ` Source: ${market.source}.` : ''}{Array.isArray(market.mandis) ? ` ${market.mandis.length} mandis.` : ''}</Text>
              </View>
            ) : (
              <Text style={styles.mutedText}>Market data is not available right now.</Text>
            )}

            <View style={s.footer}>
              <Text style={styles.mutedText}><Text style={s.bold}>Disclaimer:</Text> Yield and fertilizer figures are estimates based on the stored crop record, weather data, and available models. They are not guarantees. For major decisions, confirm with a local agronomist or agriculture officer.</Text>
              <Text style={styles.mutedText}>FarmAssist · {reportId} · Generated {fmtDate(generatedAt || new Date().toISOString())}</Text>
            </View>
          </View>
        </View>
      ) : null}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  chipScroll: { marginBottom: 12 },
  chipRow: { gap: 10, paddingRight: 4 },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
    borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10,
  },
  chipActive: { backgroundColor: colors.greenPale, borderColor: colors.greenMid },
  chipEmoji: { fontSize: 20 },
  chipName: { fontSize: 15, fontWeight: '700', color: colors.ink },
  chipNameActive: { color: colors.greenDeep },
  report: { backgroundColor: colors.surface, borderRadius: 16, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  letterhead: { backgroundColor: colors.greenDeep, padding: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  brand: { color: '#fff', fontSize: 22, fontWeight: '800' },
  letterheadRight: { alignItems: 'flex-end' },
  letterheadTitle: { color: '#fff', fontSize: 14, fontWeight: '700' },
  letterheadSub: { color: '#DCFCE7', fontSize: 12, marginTop: 2 },
  reportBody: { padding: 16 },
  reportHead: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, marginBottom: 4 },
  flex1: { flex: 1 },
  reportTitle: { fontSize: 22, fontWeight: '800', color: colors.greenDeep, marginBottom: 4 },
  dateBox: { alignItems: 'flex-end' },
  dateVal: { fontSize: 13, fontWeight: '700', color: colors.ink },
  inlineLoading: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10 },
  scores: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginTop: 12 },
  score: { width: '48%', borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 10 },
  scoreLabel: { fontSize: 11, color: colors.muted, textTransform: 'uppercase' },
  scoreValue: { fontSize: 16, fontWeight: '700', color: colors.greenDeep, marginTop: 4 },
  secTitle: { fontSize: 18, fontWeight: '700', color: colors.greenDeep, borderBottomWidth: 2, borderBottomColor: colors.greenPale, paddingBottom: 6, marginTop: 20, marginBottom: 12 },
  table: { borderWidth: 1, borderColor: colors.border, borderRadius: 12, overflow: 'hidden', marginBottom: 4 },
  kvRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingHorizontal: 12, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: colors.border },
  kvLabel: { fontSize: 14, color: colors.inkSecondary, flex: 1 },
  kvValue: { fontSize: 14, fontWeight: '600', color: colors.ink, textAlign: 'right', flex: 1 },
  chartBlock: { backgroundColor: '#F9FAFB', borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 14, marginTop: 12 },
  chartTitle: { fontSize: 15, fontWeight: '700', color: colors.ink, marginBottom: 8 },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 5 },
  barLabel: { fontSize: 13, color: colors.inkSecondary, width: 80 },
  barTrack: { flex: 1, height: 14, backgroundColor: colors.border, borderRadius: 999, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 999 },
  barValue: { fontSize: 13, fontWeight: '700', color: colors.ink, width: 36, textAlign: 'right' },
  aiBox: { backgroundColor: colors.warnBg, borderWidth: 1, borderColor: '#FDE68A', borderRadius: 14, padding: 16 },
  aiSummary: { fontSize: 15, lineHeight: 22, color: colors.ink },
  aiHead: { fontSize: 14, fontWeight: '700', color: colors.ink, marginTop: 12, marginBottom: 4 },
  aiText: { fontSize: 14, color: colors.inkSecondary, lineHeight: 20, marginBottom: 2 },
  bodyText: { fontSize: 14, color: colors.ink, lineHeight: 20, marginBottom: 6 },
  bold: { fontWeight: '700' },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 },
  progressTextWrap: { alignItems: 'center', width: 64 },
  progressPct: { fontSize: 18, fontWeight: '800', color: colors.greenDeep },
  tr: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: colors.border, paddingHorizontal: 8, paddingVertical: 9 },
  trHead: { backgroundColor: '#F9FAFB', borderTopWidth: 0 },
  td: { flex: 1, fontSize: 13, color: colors.ink, paddingHorizontal: 4 },
  th: { fontWeight: '700', color: colors.inkSecondary },
  footer: { borderTopWidth: 2, borderTopColor: colors.greenDeep, marginTop: 20, paddingTop: 12, gap: 6 },
});
