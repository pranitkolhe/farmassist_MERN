import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useIonAlert, useIonRouter, useIonToast } from '@ionic/react';
import Footer from '../../components/Footer';
import PageHeader from '../../components/PageHeader';
import API, { apiError } from '../../services/api';
import { getPosition } from '../../utils/geo';
import { formatDate } from '../../utils/format';
import './AddCrop.css';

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

const MyCropsScreen: React.FC = () => {
  const router = useIonRouter();
  const [presentToast] = useIonToast();
  const [presentAlert] = useIonAlert();

  const [crops, setCrops] = useState<Crop[]>([]);
  const [loading, setLoading] = useState(true);
  const [seasonal, setSeasonal] = useState<SeasonalResponse | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [tempStatus, setTempStatus] = useState<'idle' | 'loading' | 'auto' | 'manual'>('idle');
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState<'Active' | 'Completed'>('Active');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const toast = (message: string, color: 'success' | 'danger' | 'warning' = 'success') =>
    presentToast({ message, duration: 2600, color, position: 'top' });

  const fetchCrops = useCallback(async () => {
    try {
      const res = await API.get<Crop[]>('/crops/my');
      setCrops(res.data);
      setShowForm((open) => open || res.data.length === 0);
    } catch (err) {
      toast(apiError(err, 'Could not load your crops'), 'danger');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  const setField = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    if (name === 'temperature') setTempStatus('manual');
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: '' }));
  };

  const validate = () => {
    const next: Record<string, string> = {};
    if (!finalName) next.cropName = 'Choose a crop';
    if (!(Number(form.area) > 0)) next.area = 'Enter area greater than 0';
    if (!form.plantedDate) next.plantedDate = 'Pick the sowing date';
    if (form.temperature === '' || Number.isNaN(Number(form.temperature))) next.temperature = 'Enter temperature';
    (['nitrogen', 'phosphorus', 'potassium'] as const).forEach((k) => {
      if (form[k] === '' || Number(form[k]) < 0) next[k] = 'Required';
    });
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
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

      if (res.data.warning) {
        toast(`${finalName} added. Note: ${res.data.warning.reasons.join('; ')}`, 'warning');
      } else {
        toast(`${finalName} added to your farm`);
      }

      presentAlert({
        header: 'Crop added 🌱',
        message: `Generate a calendar for ${res.data.crop.cropName} to get irrigation, fertilizer and harvest reminders.`,
        buttons: [
          { text: 'Later', role: 'cancel' },
          { text: 'Open Calendar', handler: () => router.push(`/crop-calendar?crop=${res.data.crop._id}`, 'forward') },
        ],
      });
    } catch (err) {
      toast(apiError(err, 'Could not save crop'), 'danger');
    } finally {
      setSaving(false);
    }
  };

  const updateStage = async (crop: Crop, stage: string) => {
    try {
      await API.put(`/crops/update/${crop._id}`, { currentStage: stage });
      setCrops((prev) => prev.map((c) => (c._id === crop._id ? { ...c, currentStage: stage } : c)));
      toast(`${crop.cropName} moved to ${stage}`);
    } catch (err) {
      toast(apiError(err), 'danger');
    }
  };

  const markHarvested = (crop: Crop) =>
    presentAlert({
      header: `Harvest ${crop.cropName}?`,
      message: 'This moves the crop to your harvested list.',
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        {
          text: 'Mark harvested',
          handler: async () => {
            try {
              await API.put(`/crops/complete/${crop._id}`);
              await fetchCrops();
              toast(`${crop.cropName} marked as harvested 🌾`);
            } catch (err) {
              toast(apiError(err), 'danger');
            }
          },
        },
      ],
    });

  const deleteCrop = (crop: Crop) =>
    presentAlert({
      header: `Delete ${crop.cropName}?`,
      message: 'Its calendar and tasks will also be removed. This cannot be undone.',
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        {
          text: 'Delete',
          role: 'destructive',
          handler: async () => {
            try {
              await API.delete(`/crops/delete/${crop._id}`);
              setCrops((prev) => prev.filter((c) => c._id !== crop._id));
              toast(`${crop.cropName} deleted`);
            } catch (err) {
              toast(apiError(err), 'danger');
            }
          },
        },
      ],
    });

  const activeCrops = crops.filter((c) => c.status === 'Active');
  const completedCrops = crops.filter((c) => c.status === 'Completed');
  const totalAcres = activeCrops.reduce((s, c) => s + (c.unit === 'Hectares' ? c.area * 2.471 : c.area), 0);
  const list = tab === 'Active' ? activeCrops : completedCrops;

  const fieldError = (name: string) => (errors[name] ? <span className="fa-error-text">{errors[name]}</span> : null);

  return (
    <div className="fa-page mc-page">
      <PageHeader
        title="My Crops"
        subtitle={seasonal ? `${seasonal.season} season · ${activeCrops.length} growing` : 'Manage your fields'}
        actions={
          !showForm && (
            <button type="button" className="fa-btn fa-btn-sm" onClick={() => setShowForm(true)}>
              + Add crop
            </button>
          )
        }
      />

      <div className="fa-container">
        <div className="fa-stats mc-stats">
          <div className="fa-stat">
            <div className="fa-stat-value">{activeCrops.length}</div>
            <div className="fa-stat-label">Growing now</div>
          </div>
          <div className="fa-stat">
            <div className="fa-stat-value">{totalAcres ? totalAcres.toFixed(1) : 0}</div>
            <div className="fa-stat-label">Acres under crop</div>
          </div>
          <div className="fa-stat">
            <div className="fa-stat-value">{completedCrops.length}</div>
            <div className="fa-stat-label">Harvested</div>
          </div>
        </div>

        <div className={showForm ? 'fa-split mc-layout' : 'mc-layout-single'}>
          {showForm && (
            <form className="fa-card mc-form fa-fade-up" onSubmit={handleSubmit} noValidate>
              <div className="fa-card-head">
                <div>
                  <div className="fa-card-title">🌱 Add a new crop</div>
                  <div className="fa-card-sub">Details power your calendar, fertilizer and yield plans</div>
                </div>
                {crops.length > 0 && (
                  <button type="button" className="fa-icon-btn" onClick={() => setShowForm(false)} aria-label="Close form">
                    ✕
                  </button>
                )}
              </div>

              <div className="fa-field">
                <label className="fa-label">
                  Crop<span className="req">*</span>
                </label>
                <select name="cropName" className={`fa-select ${errors.cropName ? 'invalid' : ''}`} value={form.cropName} onChange={setField}>
                  <option value="">Select crop</option>
                  {seasonal && (
                    <optgroup label={`✓ Recommended for ${seasonal.season}`}>
                      {seasonal.crops.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </optgroup>
                  )}
                  {seasonal && (
                    <optgroup label="Other crops">
                      {seasonal.otherCrops.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </optgroup>
                  )}
                  <option value={OTHER}>Other (type name)…</option>
                </select>
                {fieldError('cropName')}
              </div>

              {form.cropName === OTHER && (
                <div className="fa-field">
                  <label className="fa-label">
                    Crop name<span className="req">*</span>
                  </label>
                  <input name="customCropName" className="fa-input" placeholder="e.g. Chilli" value={form.customCropName} onChange={setField} />
                </div>
              )}

              {suitability && (
                <div className={`fa-alert ${suitability.ok ? 'success' : 'warn'} mc-suit`}>
                  <span>{suitability.ok ? '✅' : '⚠️'}</span>
                  <div>
                    {suitability.ok ? (
                      <>
                        <strong>{finalName}</strong> suits the current season, temperature and soil.
                      </>
                    ) : (
                      <>
                        <strong>{finalName}</strong> may not be ideal: {suitability.reasons.join('; ')}. You can still add it.
                      </>
                    )}
                  </div>
                </div>
              )}

              <div className="fa-row">
                <div className="fa-field">
                  <label className="fa-label">
                    Area<span className="req">*</span>
                  </label>
                  <div className="fa-input-group">
                    <input
                      type="number"
                      name="area"
                      min="0"
                      step="0.1"
                      inputMode="decimal"
                      className={`fa-input ${errors.area ? 'invalid' : ''}`}
                      placeholder="2"
                      value={form.area}
                      onChange={setField}
                    />
                    <select name="unit" className="fa-select" value={form.unit} onChange={setField} aria-label="Area unit">
                      <option value="Acres">Acres</option>
                      <option value="Hectares">Hectares</option>
                    </select>
                  </div>
                  {fieldError('area')}
                </div>
                <div className="fa-field">
                  <label className="fa-label">
                    Sowing date<span className="req">*</span>
                  </label>
                  <input type="date" name="plantedDate" max={today()} className="fa-input" value={form.plantedDate} onChange={setField} />
                  {fieldError('plantedDate')}
                </div>
              </div>

              <div className="fa-row">
                <div className="fa-field">
                  <label className="fa-label">
                    Soil type<span className="req">*</span>
                  </label>
                  <select name="soilType" className="fa-select" value={form.soilType} onChange={setField}>
                    {SOILS.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <div className="fa-field">
                  <label className="fa-label">Current stage</label>
                  <select name="currentStage" className="fa-select" value={form.currentStage} onChange={setField}>
                    {STAGES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="fa-field">
                <label className="fa-label">
                  Field temperature (°C)<span className="req">*</span>
                </label>
                <div className="mc-temp-row">
                  <input
                    type="number"
                    name="temperature"
                    inputMode="decimal"
                    className={`fa-input ${errors.temperature ? 'invalid' : ''}`}
                    placeholder={tempStatus === 'loading' ? 'Detecting…' : 'e.g. 28'}
                    value={form.temperature}
                    onChange={setField}
                  />
                  <button type="button" className="fa-btn fa-btn-outline" onClick={fetchTemperature} disabled={tempStatus === 'loading'}>
                    {tempStatus === 'loading' ? <span className="fa-spinner" /> : '📍'} Live
                  </button>
                </div>
                <span className="fa-hint">
                  {tempStatus === 'auto'
                    ? 'Filled from live weather at your location — edit if needed'
                    : tempStatus === 'manual'
                      ? 'Enter the current field temperature'
                      : 'Detecting your local temperature…'}
                </span>
                {fieldError('temperature')}
              </div>

              <div className="fa-label mc-npk-title">Soil nutrients (kg/ha)<span className="req">*</span></div>
              <div className="fa-row-3">
                {(
                  [
                    ['nitrogen', 'N', 'Nitrogen'],
                    ['phosphorus', 'P', 'Phosphorus'],
                    ['potassium', 'K', 'Potassium'],
                  ] as const
                ).map(([name, sym, label]) => (
                  <div className="fa-field" key={name}>
                    <div className={`mc-npk ${errors[name] ? 'invalid' : ''}`}>
                      <span className={`mc-npk-sym sym-${sym.toLowerCase()}`}>{sym}</span>
                      <input
                        type="number"
                        name={name}
                        min="0"
                        inputMode="numeric"
                        aria-label={`${label} kg per hectare`}
                        placeholder={label}
                        value={form[name]}
                        onChange={setField}
                      />
                    </div>
                  </div>
                ))}
              </div>
              <p className="fa-hint mc-npk-hint">
                Use values from your Soil Health Card. Typical ranges: N 40–120, P 20–60, K 20–80.
              </p>

              <button type="submit" className="fa-btn fa-btn-primary fa-btn-block" disabled={saving}>
                {saving ? <span className="fa-spinner" /> : null}
                {saving ? 'Saving…' : 'Save crop'}
              </button>
            </form>
          )}

          <section>
            <div className="fa-tabs mc-tabs">
              <button type="button" className={`fa-tab ${tab === 'Active' ? 'active' : ''}`} onClick={() => setTab('Active')}>
                Growing ({activeCrops.length})
              </button>
              <button type="button" className={`fa-tab ${tab === 'Completed' ? 'active' : ''}`} onClick={() => setTab('Completed')}>
                Harvested ({completedCrops.length})
              </button>
            </div>

            {loading ? (
              <div className="mc-list">
                {[0, 1].map((i) => (
                  <div key={i} className="fa-skeleton" style={{ height: 150 }} />
                ))}
              </div>
            ) : list.length === 0 ? (
              <div className="fa-empty">
                <div className="fa-empty-icon">{tab === 'Active' ? '🌱' : '🌾'}</div>
                <div className="fa-empty-title">{tab === 'Active' ? 'No crops growing yet' : 'Nothing harvested yet'}</div>
                <div className="fa-empty-text">
                  {tab === 'Active'
                    ? 'Add the crops in your fields to unlock schedules, fertilizer plans and yield forecasts.'
                    : 'Crops you mark as harvested will appear here.'}
                </div>
                {tab === 'Active' && !showForm && (
                  <button type="button" className="fa-btn fa-btn-primary" onClick={() => setShowForm(true)}>
                    + Add your first crop
                  </button>
                )}
              </div>
            ) : (
              <div className="mc-list">
                {list.map((crop) => {
                  const stageIdx = STAGES.indexOf(crop.currentStage);
                  return (
                    <article key={crop._id} className="fa-card mc-crop fa-fade-up">
                      <div className="mc-crop-head">
                        <div className="mc-crop-avatar">{crop.cropName.charAt(0)}</div>
                        <div className="mc-crop-info">
                          <h3 className="mc-crop-name">{crop.cropName}</h3>
                          <div className="mc-crop-meta">
                            {crop.area} {crop.unit}
                            {crop.soilType ? ` · ${crop.soilType} soil` : ''}
                          </div>
                        </div>
                        {crop.status === 'Active' ? (
                          <span className="fa-badge green">Day {daysSince(crop.plantedDate)}</span>
                        ) : (
                          <span className="fa-badge amber">Harvested</span>
                        )}
                      </div>

                      {crop.status === 'Active' && (
                        <div className="mc-stage">
                          <div className="mc-stage-track">
                            {STAGES.map((s, i) => (
                              <span key={s} className={`mc-stage-dot ${i <= stageIdx ? 'done' : ''}`} title={s} />
                            ))}
                          </div>
                          <select
                            className="fa-select mc-stage-select"
                            value={crop.currentStage}
                            onChange={(e) => updateStage(crop, e.target.value)}
                            aria-label={`Stage of ${crop.cropName}`}
                          >
                            {STAGES.map((s) => (
                              <option key={s} value={s}>{s}</option>
                            ))}
                          </select>
                        </div>
                      )}

                      <div className="mc-dates">
                        <div>
                          <span className="mc-date-label">Sown</span>
                          <span className="mc-date-val">{formatDate(crop.plantedDate)}</span>
                        </div>
                        {crop.status === 'Completed' && (
                          <div>
                            <span className="mc-date-label">Harvested</span>
                            <span className="mc-date-val">{formatDate(crop.harvestedDate)}</span>
                          </div>
                        )}
                        <div>
                          <span className="mc-date-label">N · P · K</span>
                          <span className="mc-date-val">
                            {crop.nitrogen ?? '–'} · {crop.phosphorus ?? '–'} · {crop.potassium ?? '–'}
                          </span>
                        </div>
                      </div>

                      <div className="mc-actions">
                        {crop.status === 'Active' && (
                          <>
                            <button type="button" className="fa-btn fa-btn-secondary fa-btn-sm" onClick={() => router.push(`/crop-calendar?crop=${crop._id}`, 'forward')}>
                              📅 Calendar
                            </button>
                            <button type="button" className="fa-btn fa-btn-outline fa-btn-sm" onClick={() => router.push(`/fertilizer?crop=${crop._id}`, 'forward')}>
                              🧪 Fertilizer
                            </button>
                            <button type="button" className="fa-btn fa-btn-outline fa-btn-sm" onClick={() => markHarvested(crop)}>
                              🌾 Harvested
                            </button>
                          </>
                        )}
                        <button type="button" className="fa-icon-btn danger" onClick={() => deleteCrop(crop)} aria-label={`Delete ${crop.cropName}`}>
                          🗑
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>

      <Footer />
    </div>
  );
};

export default MyCropsScreen;
