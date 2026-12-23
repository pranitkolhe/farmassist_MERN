import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useIonRouter } from '@ionic/react';
import './CropReports.css';
import Footer from '../../components/Footer';
import API, { apiError } from '../../services/api';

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
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};

const daysSince = (value?: string | null): number | null => {
  if (!value) return null;
  const d = new Date(value).getTime();
  if (Number.isNaN(d)) return null;
  return Math.max(0, Math.floor((Date.now() - d) / 86400000));
};

const BarChart: React.FC<{ items: { label: string; value: number; color: string }[] }> = ({ items }) => {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="cr-bars">
      {items.map((item) => (
        <div className="cr-bar-row" key={item.label}>
          <span className="cr-bar-label">{item.label}</span>
          <div className="cr-bar-track">
            <div className="cr-bar-fill" style={{ width: `${Math.min(100, (item.value / max) * 100)}%`, background: item.color }} />
          </div>
          <span className="cr-bar-value">{item.value}</span>
        </div>
      ))}
    </div>
  );
};

const ProgressRing: React.FC<{ percent: number }> = ({ percent }) => {
  const r = 34;
  const circ = 2 * Math.PI * r;
  return (
    <div className="cr-ring-wrap">
      <svg width="84" height="84" viewBox="0 0 84 84" aria-label={`${percent}% tasks completed`}>
        <circle cx="42" cy="42" r={r} fill="none" stroke="#E5E7EB" strokeWidth="10" />
        <circle cx="42" cy="42" r={r} fill="none" stroke="#16A34A" strokeWidth="10" strokeLinecap="round" strokeDasharray={circ} strokeDashoffset={circ - (percent / 100) * circ} transform="rotate(-90 42 42)" />
        <text x="42" y="46" textAnchor="middle" fontSize="16" fontWeight="700" fill="#0F4A1E">{percent}%</text>
      </svg>
      <span>tasks done</span>
    </div>
  );
};

const CropReports: React.FC = () => {
  const router = useIonRouter();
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
  // Backend /yield-prediction/me returns total yield as a STRING in
  // predictedYield, e.g. "12.50 tons" — not as a totalYield number.
  // The old code only read totalYield, so total yield always showed "—".
  const totalYield = (() => {
    if (!yieldEntry) return null;
    if (typeof yieldEntry.totalYield === 'number') return yieldEntry.totalYield;
    if (typeof yieldEntry.total_yield === 'number') return yieldEntry.total_yield;
    if (typeof yieldEntry.predictedYield === 'string') {
      const n = parseFloat(yieldEntry.predictedYield.replace(/[^0-9.]/g, ''));
      if (!Number.isNaN(n)) return n;
    }
    if (typeof yieldEntry.predictedYield === 'number') return yieldEntry.predictedYield;
    if (typeof yieldPerAcre === 'number' && selected) return Number((yieldPerAcre * (yieldEntry.areaAcres ?? acresOf(selected))).toFixed(2));
    return null;
  })();

  // Print the report in its own small window instead of printing the
  // whole Ionic page. Printing the Ionic page was the blank/slow bug:
  // the browser had to render the entire app stack (including hidden
  // pages kept mounted by IonRouterOutlet) inside a fixed-height scroll
  // container, which came out blank and took a long time. The new window
  // contains only this report plus its own styles, so it prints fast
  // and in full. If a popup blocker stops it, fall back to normal print.
  const handlePrint = () => {
    const reportEl = document.getElementById('crop-report');
    if (!reportEl || !selected) { window.print(); return; }
    const clone = reportEl.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('.cr-no-print').forEach((n) => n.remove());
    const fileName = `FarmAssist-${cropNameOf(selected)}-Report`;
    const printWindow = window.open('', '_blank', 'width=900,height=1100');
    if (!printWindow) { window.print(); return; }
    const printCss = `
      * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; box-sizing: border-box; }
      body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #111827; background: #fff; }
      .cr-report { background: #fff; }
      .cr-letterhead { display: flex; justify-content: space-between; align-items: center; gap: 16px; background: linear-gradient(135deg, #0F4A1E, #16A34A); color: #fff; padding: 20px 24px; }
      .cr-brand { display: flex; align-items: center; gap: 10px; font-size: 26px; font-weight: 800; }
      .cr-brand-leaf { font-size: 30px; }
      .cr-letterhead-right { display: flex; flex-direction: column; text-align: right; font-size: 13px; }
      .cr-letterhead-right strong { font-size: 16px; }
      .cr-report-head { display: flex; justify-content: space-between; gap: 16px; padding: 22px 24px 0; }
      .cr-report-head h2 { margin: 0 0 4px; font-size: 26px; color: #0F4A1E; }
      .cr-report-head p { margin: 0; color: #6B7280; }
      .cr-report-date { text-align: right; color: #6B7280; font-size: 13px; }
      .cr-scorecards { display: grid; grid-template-columns: repeat(5, 1fr); gap: 12px; padding: 20px 24px 0; }
      .cr-score { background: #F0FDF4; border: 1px solid #BBF7D0; border-radius: 12px; padding: 12px; display: flex; flex-direction: column; gap: 4px; }
      .cr-score:nth-child(2) { background: #EFF6FF; border-color: #BFDBFE; }
      .cr-score:nth-child(3) { background: #FFFBEB; border-color: #FDE68A; }
      .cr-score:nth-child(4) { background: #F5F3FF; border-color: #DDD6FE; }
      .cr-score:nth-child(5) { background: #FEF2F2; border-color: #FECACA; }
      .cr-score span { font-size: 12px; color: #6B7280; text-transform: uppercase; }
      .cr-score strong { font-size: 16px; color: #0F4A1E; }
      .cr-section { padding: 20px 24px 0; break-inside: auto; }
      .cr-section h3 { margin: 0 0 12px; font-size: 19px; color: #0F4A1E; border-bottom: 2px solid #DCFCE7; padding-bottom: 6px; }
      .cr-section h4 { margin: 14px 0 8px; }
      .cr-table { width: 100%; border-collapse: collapse; font-size: 14px; }
      .cr-table th, .cr-table td { border: 1px solid #E5E7EB; padding: 8px 10px; text-align: left; }
      .cr-table th { background: #F9FAFB; }
      .cr-table thead { display: table-header-group; }
      .cr-table tr { break-inside: avoid; }
      .cr-chart-block { background: #F9FAFB; border: 1px solid #E5E7EB; border-radius: 12px; padding: 14px; margin-top: 14px; break-inside: avoid; }
      .cr-chart-note, .cr-muted { color: #6B7280; }
      .cr-bars { display: flex; flex-direction: column; gap: 10px; }
      .cr-bar-row { display: grid; grid-template-columns: 110px 1fr 44px; gap: 10px; align-items: center; font-size: 14px; }
      .cr-bar-track { height: 14px; background: #E5E7EB; border-radius: 999px; overflow: hidden; }
      .cr-bar-fill { height: 100%; border-radius: 999px; }
      .cr-bar-value { text-align: right; font-weight: 700; }
      .cr-ai { background: #FFFBEB; border: 1px solid #FDE68A; border-radius: 14px; padding: 16px; }
      .cr-ai-summary { font-size: 16px; line-height: 1.55; }
      .cr-ai-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
      .cr-ai-grid p { color: #374151; line-height: 1.5; }
      .cr-steps { line-height: 1.6; padding-left: 4px; list-style: none; }
      .cr-progress-row { display: flex; gap: 16px; align-items: center; }
      .cr-ring-wrap { display: flex; flex-direction: column; align-items: center; color: #6B7280; font-size: 12px; }
      .cr-report-footer { border-top: 2px solid #0F4A1E; margin: 22px 24px 24px; padding-top: 12px; color: #6B7280; font-size: 13px; line-height: 1.5; break-inside: avoid; }
      .print-toolbar { position: sticky; top: 0; z-index: 10; display: flex; align-items: center; gap: 12px; flex-wrap: wrap; background: #0F4A1E; color: #fff; padding: 12px 16px; }
      .print-toolbar strong { font-size: 16px; }
      .print-toolbar span { font-size: 13px; opacity: .9; }
      .print-toolbar button { border: 0; border-radius: 10px; padding: 10px 18px; cursor: pointer; font-weight: 700; }
      .print-toolbar .dl-btn { background: #fff; color: #0F4A1E; margin-left: auto; }
      .print-toolbar .close-btn { background: transparent; color: #fff; border: 1px solid rgba(255,255,255,.5); }
      @page { size: A4; margin: 10mm; }
      @media print { .print-toolbar { display: none !important; } }
    `;
    // Two-step flow, as requested: this opens ONLY the preview. Nothing
    // prints yet. The preview window has its own Download button on top;
    // only clicking that button opens the print / Save-as-PDF dialog.
    const toolbar = `<div class="print-toolbar"><strong>📄 Report preview</strong><span>${fileName}</span><button type="button" class="dl-btn" onclick="window.print()">⬇ Download PDF</button><button type="button" class="close-btn" onclick="window.close()">Close</button></div>`;
    printWindow.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${fileName}</title><style>${printCss}</style></head><body>${toolbar}${clone.outerHTML}</body></html>`);
    printWindow.document.close();
    printWindow.focus();
  };

  return (
    <div className="cr-page">
      <div className="cr-no-print">
        <div className="cr-topbar">
          <button type="button" className="cr-back" onClick={() => router.push('/home', 'back')} aria-label="Go back">←</button>
          <div>
            <h1 className="cr-title">Crop Reports</h1>
            <p className="cr-sub">Pick a crop, review its full story, and download a professional report.</p>
          </div>
        </div>

        {listLoading && <div className="cr-card cr-muted">Loading your crops…</div>}
        {listError && <div className="cr-card cr-error">{listError} <button type="button" onClick={loadList}>Retry</button></div>}
        {!listLoading && !crops.length && !listError && (
          <div className="cr-card cr-muted">No crops yet. Add a crop first, then come back here for its report. <button type="button" className="cr-btn" onClick={() => router.push('/add-crop', 'forward')}>Add a crop</button></div>
        )}
        {crops.length > 0 && (
          <div className="cr-crop-picker">
            {crops.map((c) => (
              <button key={cropIdOf(c)} type="button" className={`cr-crop-chip ${cropIdOf(c) === selectedId ? 'active' : ''}`} onClick={() => setSelectedId(cropIdOf(c))}>
                <span className="cr-crop-emoji">🌱</span>
                <span><strong>{cropNameOf(c)}</strong><small>{c.currentStage || '—'} · {c.area} {c.unit || 'Acres'}</small></span>
              </button>
            ))}
          </div>
        )}
      </div>

      {selected && (
        <div className="cr-report" id="crop-report">
          <header className="cr-letterhead">
            <div className="cr-brand"><span className="cr-brand-leaf">🌾</span><span>FarmAssist</span></div>
            <div className="cr-letterhead-right"><strong>Crop Intelligence Report</strong><span>Report {reportId}</span></div>
          </header>
          <div className="cr-report-head">
            <div>
              <h2>{cropNameOf(selected)} Report</h2>
              <p>{profile?.user?.name || profile?.name || 'Farmer'}{profile?.district ? ` · ${profile.district}` : ''}{profile?.state ? `, ${profile.state}` : ''}</p>
            </div>
            <div className="cr-report-date">Generated<br /><strong>{fmtDate(generatedAt || new Date().toISOString())}</strong></div>
          </div>

          <div className="cr-no-print cr-actions">
            <button type="button" className="cr-btn primary" onClick={handlePrint} disabled={reportLoading}>⬇ Download PDF</button>
            <button type="button" className="cr-btn" onClick={() => loadReport(selected)} disabled={reportLoading}>↻ Regenerate</button>
            <span className="cr-print-hint">Opens a preview first — tap Download on top of the preview to save it as PDF.</span>
          </div>
          {reportLoading && <div className="cr-card cr-muted cr-no-print">Generating your report…</div>}
          {reportError && <div className="cr-card cr-error cr-no-print">{reportError}</div>}
          {explainSource === 'local' && <div className="cr-note cr-no-print">AI explanation is not active yet — add GEMINI_API_KEY to backend/.env to enable Gemini. The report below still uses your crop data.</div>}

          <section className="cr-scorecards">
            <div className="cr-score"><span>Stage</span><strong>{selected.currentStage || '—'}</strong></div>
            <div className="cr-score"><span>Area</span><strong>{selected.area} {selected.unit || 'Acres'}</strong></div>
            <div className="cr-score"><span>Days since sowing</span><strong>{daysSince(selected.plantedDate) ?? '—'}</strong></div>
            <div className="cr-score"><span>Predicted yield / acre</span><strong>{yieldPerAcre ? `${yieldPerAcre} tons` : '—'}</strong></div>
            <div className="cr-score"><span>Total predicted yield</span><strong>{totalYield ? `${totalYield} tons` : '—'}</strong></div>
          </section>

          <section className="cr-section">
            <h3>🌱 Crop details &amp; history</h3>
            <table className="cr-table"><tbody>
              <tr><td>Crop</td><td>{cropNameOf(selected)}</td><td>Status</td><td>{selected.status || 'Active'}</td></tr>
              <tr><td>Sowing date</td><td>{fmtDate(selected.plantedDate)}</td><td>Harvest date</td><td>{fmtDate(selected.harvestedDate)}</td></tr>
              <tr><td>Soil type</td><td>{selected.soilType || '—'}</td><td>Temperature</td><td>{selected.temperature ?? '—'}°C</td></tr>
              <tr><td>Nitrogen / Phosphorus / Potassium</td><td colSpan={3}>{selected.nitrogen ?? '—'} / {selected.phosphorus ?? '—'} / {selected.potassium ?? '—'} kg/ha</td></tr>
            </tbody></table>
            <div className="cr-chart-block">
              <h4>Soil nutrients (N / P / K)</h4>
              <BarChart items={[
                { label: 'Nitrogen', value: Number(selected.nitrogen || 0), color: '#16A34A' },
                { label: 'Phosphorus', value: Number(selected.phosphorus || 0), color: '#2563EB' },
                { label: 'Potassium', value: Number(selected.potassium || 0), color: '#CA8A04' },
              ]} />
              <p className="cr-chart-note">Values are the soil NPK stored for this crop. Fertilizer doses in this report are calculated from these values and the crop stage.</p>
            </div>
          </section>

          <section className="cr-section">
            <h3>🤖 Explainable AI insights</h3>
            {!explanation && !reportLoading && <p className="cr-muted">Explanation not available yet. Press Regenerate to try again.</p>}
            {explanation && (
              <div className="cr-ai">
                <p className="cr-ai-summary">{explanation.summary}</p>
                <div className="cr-ai-grid">
                  <div><h4>Why this yield?</h4><p>{explanation.yieldExplanation}</p></div>
                  <div><h4>Why this fertilizer?</h4><p>{explanation.fertilizerExplanation}</p></div>
                  <div><h4>Weather risk</h4><p>{explanation.weatherRisk}</p></div>
                  <div><h4>Disease watch</h4><p>{explanation.diseaseWatch}</p></div>
                </div>
                <h4>Recommended next steps</h4>
                <ul className="cr-steps">{(explanation.nextSteps || []).map((s, i) => <li key={i}>☐ {s}</li>)}</ul>
                <p className="cr-source">Explanation source: {explainSource === 'gemini' ? 'Gemini AI' : 'Local crop-data summary'}</p>
              </div>
            )}
          </section>

          <section className="cr-section">
            <h3>📈 Yield prediction</h3>
            {yieldEntry ? (
              <>
                <div className="cr-scorecards" style={{ padding: '0' }}>
                  <div className="cr-score"><span>Yield / acre</span><strong>{yieldPerAcre ? `${yieldPerAcre} tons` : '—'}</strong></div>
                  <div className="cr-score"><span>Total predicted yield</span><strong>{totalYield ? `${totalYield} tons` : '—'}</strong></div>
                  <div className="cr-score"><span>Area</span><strong>{yieldEntry.areaAcres ?? acresOf(selected).toFixed(2)} acres</strong></div>
                  <div className="cr-score"><span>Growth progress</span><strong>{yieldEntry.growthProgress ?? progress}%</strong></div>
                  <div className="cr-score"><span>Expected harvest</span><strong>{yieldEntry.harvestDate || '—'}</strong></div>
                </div>
                <table className="cr-table" style={{ marginTop: '14px' }}><tbody>
                  <tr><td>Quality score</td><td>{yieldEntry.qualityScore || '—'}</td><td>Soil health</td><td>{yieldEntry.detailedAnalysis?.soilHealth != null ? `${yieldEntry.detailedAnalysis.soilHealth}%` : '—'}</td></tr>
                  <tr><td>Water status</td><td>{yieldEntry.detailedAnalysis?.waterStatus != null ? `${yieldEntry.detailedAnalysis.waterStatus}%` : '—'}</td><td>Pest risk</td><td>{yieldEntry.detailedAnalysis?.pestRisk || '—'}</td></tr>
                  <tr><td colSpan={1}>Weather impact</td><td colSpan={3}>{yieldEntry.detailedAnalysis?.weatherImpact || '—'}</td></tr>
                </tbody></table>
                {Array.isArray(yieldEntry.detailedAnalysis?.recommendations) && yieldEntry.detailedAnalysis.recommendations.length > 0 && (
                  <><h4>Yield recommendations</h4><ul className="cr-list">{yieldEntry.detailedAnalysis.recommendations.map((r: string, i: number) => <li key={i}>{r}</li>)}</ul></>
                )}
                <p className="cr-chart-note">Total predicted yield = yield per acre × area in acres. This is the backend's own prediction for this crop, shown here in full so it cannot be missed.</p>
              </>
            ) : <p className="cr-muted">No yield prediction is available for this crop. Yield predictions are only returned for active crops — completed crops have no entry in /yield-prediction/me.</p>}
          </section>

          <section className="cr-section cr-avoid-break">
            <h3>📅 Crop calendar progress</h3>
            <div className="cr-progress-row"><ProgressRing percent={progress} /><p>{completedCount} of {activities.length} tasks completed. Upcoming tasks are listed below — overdue tasks need attention first.</p></div>
            {activities.length ? (
              <table className="cr-table"><thead><tr><th>Task</th><th>Stage</th><th>Date</th><th>Status</th></tr></thead><tbody>
                {activities.slice(0, 12).map((a: AnyObj, i: number) => (
                  <tr key={a._id || a.id || i}><td>{a.label || a.activityType || a.type || 'Task'}</td><td>{a.stage || '—'}</td><td>{fmtDate(a.scheduledDate || a.date)}</td><td>{a.status || 'pending'}</td></tr>
                ))}
              </tbody></table>
            ) : <p className="cr-muted">No calendar tasks found for this crop. Generate a schedule from the Crop Calendar page.</p>}
          </section>

          <section className="cr-section">
            <h3>🌦️ Weather</h3>
            {weather ? (
              <>
                <p><strong>{weather.location || 'Local forecast'}</strong>{weather.current ? ` — ${Math.round(weather.current.temperature)}°C, humidity ${Math.round(weather.current.humidity)}%, wind ${Math.round(weather.current.windspeed)} km/h` : ''}</p>
                {weatherTemps.length > 0 && (
                  <div className="cr-chart-block"><h4>Next 7 days — maximum temperature (°C)</h4>
                    <BarChart items={weatherTemps.map((t, i) => ({ label: `Day ${i + 1}`, value: Math.round(t), color: '#0284C7' }))} />
                  </div>
                )}
                {(weather.alerts || []).length > 0 && <ul className="cr-list">{weather.alerts.map((a: AnyObj, i: number) => <li key={i}><strong>{a.title || 'Alert'}:</strong> {a.description || ''}</li>)}</ul>}
              </>
            ) : <p className="cr-muted">Weather data is not available right now.</p>}
          </section>

          <section className="cr-section">
            <h3>🧪 Fertilizer plan</h3>
            {fertilizer ? (
              <>
                <p className="cr-muted">Calculated for {cropNameOf(selected)} at {selected.currentStage || 'current'} stage, {acresOf(selected).toFixed(2)} acres. Soil pH is taken as 6.5 when no soil test pH is stored for this crop.</p>
                {fertPlan.length ? (
                  <table className="cr-table"><thead><tr><th>Item</th><th>Detail</th></tr></thead><tbody>
                    {fertPlan.slice(0, 12).map((p: any, i: number) => (
                      <tr key={i}><td>{p.name || p.fertilizer || p.product || `Item ${i + 1}`}</td><td>{p.dose || p.quantity || p.amount || p.detail ? `${p.dose || p.quantity || p.amount || ''} ${p.unit || ''} ${p.detail || ''}`.trim() : JSON.stringify(p).slice(0, 120)}</td></tr>
                    ))}
                  </tbody></table>
                ) : <p>{fertilizer.summary || fertilizer.message || 'Fertilizer plan details are available in the Fertilizer section of the app.'}</p>}
              </>
            ) : <p className="cr-muted">Fertilizer plan is not available right now.</p>}
          </section>

          <section className="cr-section">
            <h3>🩺 Disease history</h3>
            {disease.length ? (
              <table className="cr-table"><thead><tr><th>Disease</th><th>Severity</th><th>Confidence</th><th>Date</th></tr></thead><tbody>
                {disease.slice(0, 8).map((d: AnyObj, i: number) => (
                  <tr key={d._id || i}><td>{d.disease || d.name || '—'}</td><td>{d.severity || '—'}</td><td>{d.confidence ? `${Math.round(Number(d.confidence) * (Number(d.confidence) <= 1 ? 100 : 1))}%` : '—'}</td><td>{fmtDate(d.createdAt || d.date)}</td></tr>
                ))}
              </tbody></table>
            ) : <p className="cr-muted">No disease scans recorded for this crop.</p>}
          </section>

          {market && (
            <section className="cr-section">
              <h3>💰 Market snapshot</h3>
              <p>Latest available market information for {cropNameOf(selected)} is shown in the Market Prices section. {market.source ? `Source: ${market.source}.` : ''}</p>
            </section>
          )}

          <footer className="cr-report-footer">
            <p><strong>Disclaimer:</strong> Yield and fertilizer figures are estimates based on the stored crop record, weather data, and available models. They are not guarantees. For major decisions, confirm with a local agronomist or agriculture officer.</p>
            <p>FarmAssist · {reportId} · Generated {fmtDate(generatedAt || new Date().toISOString())}</p>
          </footer>
        </div>
      )}

      <div className="cr-no-print"><Footer /></div>
    </div>
  );
};

export default CropReports;
