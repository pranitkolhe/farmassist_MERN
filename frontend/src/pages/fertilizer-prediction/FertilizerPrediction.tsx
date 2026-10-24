import React, { useEffect, useMemo, useState } from 'react';
import { useIonRouter } from '@ionic/react';
import './FertilizerPrediction.css';
import Footer from '../../components/Footer';
import API, { apiError } from '../../services/api';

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
  { value: 'Basal', label: '1. Sowing / Basal' },
  { value: 'Vegetative', label: '2. Vegetative growth' },
  { value: 'Flowering', label: '3. Flowering' },
  { value: 'Reproductive', label: '4. Grain / fruit filling' },
  { value: 'Maturity', label: '5. Ripening' },
];

// Crop stage stored on My Crops → fertilizer application stage
const CROP_STAGE_TO_FERT: Record<string, string> = {
  Sowing: 'Basal',
  Germination: 'Basal',
  Vegetative: 'Vegetative',
  Flowering: 'Flowering',
  Maturation: 'Maturity',
};

const STATUS_UI: Record<string, { label: string; cls: string }> = {
  low: { label: 'Low', cls: 'status-low' },
  optimal: { label: 'Good', cls: 'status-opt' },
  high: { label: 'High', cls: 'status-high' },
  acidic: { label: 'Acidic', cls: 'status-amber' },
  'slightly acidic': { label: 'Slightly acidic', cls: 'status-amber' },
  alkaline: { label: 'Alkaline', cls: 'status-amber' },
  'strongly alkaline': { label: 'Strongly alkaline', cls: 'status-low' },
};

const NUTRIENTS = [
  { key: 'N' as const, sym: 'N', name: 'Nitrogen', role: 'Leaves & growth', cls: 'sym-n', bar: 'bar-fill-n' },
  { key: 'P' as const, sym: 'P', name: 'Phosphorus', role: 'Roots & flowers', cls: 'sym-p', bar: 'bar-fill-p' },
  { key: 'K' as const, sym: 'K', name: 'Potassium', role: 'Strength & grain', cls: 'sym-k', bar: 'bar-fill-k' },
];

const inr = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN');

const FertilizerRecommendation: React.FC = () => {
  const router = useIonRouter();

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
      }
      const wanted = new URLSearchParams(window.location.search).get('crop');
      const target = mine.find((c) => c.id === wanted) || mine[0];
      if (target) applyMyCrop(target);
      else calculate();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    calculate();
  };

  const pickCrop = (crop: string) => {
    setSelectedCrop(crop);
    setSelectedMyCrop(null);
    calculate({ crop });
  };

  const values = { N: Number(n) || 0, P: Number(p) || 0, K: Number(k) || 0 };
  const phVal = Number(ph) || 0;

  const cards = useMemo(() => {
    if (!plan) return [];
    const list: { type: 'Chemical' | 'Organic'; node: React.ReactNode; key: string }[] = [];

    plan.products.forEach((prod) =>
      list.push({
        type: 'Chemical',
        key: prod.name,
        node: (
          <div className='fert-glass-card fert-result-card fert-card-chemical'>
            <div className='fert-res-top'>
              <div className='fert-res-badges'>
                <span className='fert-type-badge type-chemical'>⚗️ {prod.grade}</span>
              </div>
              <span className='fert-option-tag'>{prod.bags} bag{prod.bags > 1 ? 's' : ''} · ~{inr(prod.cost)}</span>
            </div>
            <h4 className='fert-res-name'>{prod.name}</h4>
            <p className='fert-res-purpose'>{prod.purpose}</p>
            <div className='fert-dosage-box'>
              <div className='fert-dosage-cell'>
                <span className='fert-dose-label'>⚖️ Season total</span>
                <span className='fert-dose-val'>
                  {prod.perAcreKg} kg/acre · {prod.totalKg} kg for {plan.acres} acre{plan.acres !== 1 ? 's' : ''}
                </span>
              </div>
              <div className='fert-dosage-cell'>
                <span className='fert-dose-label'>📍 Apply now ({plan.stageLabel})</span>
                <span className='fert-dose-val'>{prod.applyNowKg > 0 ? `${prod.applyNowKg} kg` : 'Not at this stage'}</span>
              </div>
            </div>
          </div>
        ),
      })
    );

    plan.amendments.forEach((a) =>
      list.push({
        type: 'Chemical',
        key: a.name,
        node: (
          <div className='fert-glass-card fert-result-card fert-card-chemical'>
            <div className='fert-res-top'>
              <div className='fert-res-badges'>
                <span className='fert-type-badge type-chemical'>🧱 Soil amendment</span>
              </div>
            </div>
            <h4 className='fert-res-name'>{a.name}</h4>
            <div className='fert-dosage-box'>
              <div className='fert-dosage-cell'>
                <span className='fert-dose-label'>⚖️ How much</span>
                <span className='fert-dose-val'>
                  {a.perAcreKg} kg/acre · {a.totalKg} kg total
                </span>
              </div>
            </div>
            <div className='fert-caution-box'>
              <span className='fert-caution-icon'>⚠️</span>
              <div className='fert-caution-body'>
                <span className='fert-caution-title'>How to apply</span>
                <p className='fert-caution-text'>{a.note}</p>
              </div>
            </div>
          </div>
        ),
      })
    );

    list.push({
      type: 'Organic',
      key: 'organic',
      node: (
        <div className='fert-glass-card fert-result-card fert-card-organic'>
          <div className='fert-res-top'>
            <div className='fert-res-badges'>
              <span className='fert-type-badge type-organic'>🌱 Organic</span>
            </div>
          </div>
          <h4 className='fert-res-name'>{plan.organic.name}</h4>
          <div className='fert-dosage-box'>
            <div className='fert-dosage-cell'>
              <span className='fert-dose-label'>⚖️ How much</span>
              <span className='fert-dose-val'>
                {plan.organic.perAcreKg} kg/acre · {plan.organic.totalKg} kg total
              </span>
            </div>
          </div>
          <div className='fert-advice-box'>
            <span className='fert-advice-icon'>💡</span>
            <div className='fert-advice-body'>
              <span className='fert-advice-title'>Why add organic matter</span>
              <p className='fert-advice-text'>{plan.organic.note}</p>
            </div>
          </div>
        </div>
      ),
    });

    return list;
  }, [plan]);

  const visibleCards = cards.filter((c) => filter === 'All' || c.type === filter);
  const chemicalCount = cards.filter((c) => c.type === 'Chemical').length;

  return (
    <div className='fert-page-root'>
      <nav className='fert-topbar'>
        <div className='fert-topbar-inner'>
          <div className='fert-topbar-left'>
            <button className='fert-back-btn' onClick={() => router.push('/home', 'back')} title='Go back'>
              ←
            </button>
            <div className='fert-title-group'>
              <span className='fert-brand-tag'>FARMASSIST • CROP NUTRITION</span>
              <h1 className='fert-main-title'>Fertilizer Calculator</h1>
            </div>
          </div>
        </div>
      </nav>

      <header className='fert-hero'>
        <div className='fert-hero-inner'>
          <div className='fert-hero-text'>
            <div className='fert-tag-row'>
              <span className='fert-tag-icon'>🌱</span>
              <span className='fert-tag-text'>SOIL-TEST BASED DOSE</span>
            </div>
            <h2 className='fert-hero-heading'>
              Fertilizer plan for <br />
              <em>{selectedCrop}</em>
            </h2>
            <p className='fert-hero-desc'>
              Exact quantities of DAP, Urea and MOP calculated from your soil test and the crop's nutrient needs.
            </p>
          </div>

          <div className='fert-hero-pills'>
            <div className='fert-hero-pill'>
              <span className='fert-pill-icon'>🌿</span>
              <div>
                <div className='fert-pill-val'>{STAGES.find((s) => s.value === selectedStage)?.label.slice(3) || selectedStage}</div>
                <div className='fert-pill-lbl'>Growth stage</div>
              </div>
            </div>
            <div className='fert-hero-pill'>
              <span className='fert-pill-icon'>💰</span>
              <div>
                <div className='fert-pill-val'>{plan ? inr(plan.totalCost) : '—'}</div>
                <div className='fert-pill-lbl'>Est. fertilizer cost</div>
              </div>
            </div>
          </div>
        </div>
      </header>

      <div className='fert-body'>
        <aside className='fert-control-panel'>
          <form className='fert-glass-card fert-form-card' onSubmit={handleSubmit}>
            {myCrops.length > 0 && (
              <>
                <div className='fert-step-header'>
                  <span className='fert-step-num'>★</span>
                  <div>
                    <h3 className='fert-step-title'>Your crops</h3>
                    <p className='fert-step-desc'>Uses the soil values saved with each crop</p>
                  </div>
                </div>
                <div className='fert-chips-list fert-my-crops'>
                  {myCrops.map((c) => (
                    <button
                      key={c.id}
                      type='button'
                      className={`fert-chip-btn ${selectedMyCrop === c.id ? 'fert-chip-active' : ''}`}
                      onClick={() => applyMyCrop(c)}
                    >
                      🌱 {c.cropName} · {c.acres} ac
                    </button>
                  ))}
                </div>
                <div className='fert-divider'></div>
              </>
            )}

            <div className='fert-step-header'>
              <span className='fert-step-num'>1</span>
              <div>
                <h3 className='fert-step-title'>Crop, stage & area</h3>
                <p className='fert-step-desc'>Which crop and how much land?</p>
              </div>
            </div>

            <div className='fert-input-group'>
              <label htmlFor='fertCropSelect' className='fert-input-label'>Crop</label>
              <div className='fert-select-wrap'>
                <select id='fertCropSelect' value={selectedCrop} onChange={(e) => pickCrop(e.target.value)} className='fert-select'>
                  {[...new Set([selectedCrop, ...crops])].map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <span className='fert-select-arrow'>▾</span>
              </div>
            </div>

            <div className='fert-chips-wrap'>
              <span className='fert-chips-label'>Quick select:</span>
              <div className='fert-chips-list'>
                {POPULAR_CROPS.map((c) => (
                  <button
                    key={c.name}
                    type='button'
                    className={`fert-chip-btn ${selectedCrop === c.name && !selectedMyCrop ? 'fert-chip-active' : ''}`}
                    onClick={() => pickCrop(c.name)}
                  >
                    <span>{c.icon}</span>
                    <span>{c.name}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className='fert-two-col'>
              <div className='fert-input-group'>
                <label htmlFor='fertStageSelect' className='fert-input-label'>Growth stage</label>
                <div className='fert-select-wrap'>
                  <select id='fertStageSelect' value={selectedStage} onChange={(e) => setSelectedStage(e.target.value)} className='fert-select'>
                    {STAGES.map((s) => (
                      <option key={s.value} value={s.value}>{s.label}</option>
                    ))}
                  </select>
                  <span className='fert-select-arrow'>▾</span>
                </div>
              </div>
              <div className='fert-input-group'>
                <label htmlFor='fertAcres' className='fert-input-label'>Area (acres)</label>
                <input
                  id='fertAcres'
                  type='number'
                  min='0.1'
                  step='0.1'
                  className='fert-pod-input fert-area-input'
                  value={acres}
                  onChange={(e) => setAcres(e.target.value)}
                />
              </div>
            </div>

            <div className='fert-divider'></div>

            <div className='fert-step-header'>
              <span className='fert-step-num'>2</span>
              <div>
                <h3 className='fert-step-title'>Soil test values</h3>
                <p className='fert-step-desc'>From your Soil Health Card (kg/ha)</p>
              </div>
            </div>

            <div className='fert-pods-grid'>
              {NUTRIENTS.map((nu) => {
                const value = nu.key === 'N' ? n : nu.key === 'P' ? p : k;
                const setter = nu.key === 'N' ? setN : nu.key === 'P' ? setP : setK;
                const st = plan ? STATUS_UI[plan.status[nu.key]] : null;
                return (
                  <div className='fert-pod' key={nu.key}>
                    <div className='fert-pod-top'>
                      <div className='fert-pod-title-group'>
                        <span className={`fert-pod-sym ${nu.cls}`}>{nu.sym}</span>
                        <div>
                          <span className='fert-pod-name'>{nu.name}</span>
                          <span className='fert-pod-role'>{nu.role}</span>
                        </div>
                      </div>
                    </div>
                    <div className='fert-pod-input-row'>
                      <input
                        type='number'
                        min='0'
                        value={value}
                        onChange={(e) => setter(e.target.value)}
                        className='fert-pod-input'
                        aria-label={`${nu.name} in kg per hectare`}
                      />
                      <span className='fert-pod-unit'>kg/ha</span>
                    </div>
                    {st && <span className={`fert-pod-badge ${st.cls}`}>{st.label}</span>}
                  </div>
                );
              })}

              <div className='fert-pod'>
                <div className='fert-pod-top'>
                  <div className='fert-pod-title-group'>
                    <span className='fert-pod-sym sym-ph'>pH</span>
                    <div>
                      <span className='fert-pod-name'>Soil pH</span>
                      <span className='fert-pod-role'>Acidity</span>
                    </div>
                  </div>
                </div>
                <div className='fert-pod-input-row'>
                  <input
                    type='number'
                    step='0.1'
                    min='3'
                    max='11'
                    value={ph}
                    onChange={(e) => setPh(e.target.value)}
                    className='fert-pod-input'
                    aria-label='Soil pH value'
                  />
                  <span className='fert-pod-unit'>pH</span>
                </div>
                {plan && <span className={`fert-pod-badge ${STATUS_UI[plan.status.pH]?.cls || ''}`}>{STATUS_UI[plan.status.pH]?.label}</span>}
              </div>
            </div>

            {error && <div className='fa-alert error' style={{ marginTop: 14 }}>{error}</div>}

            <button type='submit' className={`fert-action-btn ${loading ? 'fert-btn-loading' : ''}`} disabled={loading}>
              <div className='fert-btn-sheen'></div>
              <span className='fert-btn-icon'>🧮</span>
              <span className='fert-btn-text'>{loading ? 'Calculating…' : 'Calculate fertilizer plan'}</span>
            </button>
          </form>
        </aside>

        <main className='fert-dashboard'>
          <div className='fert-dash-header'>
            <div className='fert-dash-title-wrap'>
              <h3 className='fert-dash-title'>
                Plan for <span className='fert-title-crop'>{plan?.crop || selectedCrop}</span>
              </h3>
              {plan && <span className='fert-stage-pill'>{plan.stageLabel} stage</span>}
            </div>

            <div className='fert-filter-tabs'>
              {(['All', 'Chemical', 'Organic'] as const).map((tab) => (
                <button
                  key={tab}
                  type='button'
                  className={`fert-filter-tab ${filter === tab ? 'fert-tab-active' : ''}`}
                  onClick={() => setFilter(tab)}
                >
                  {tab === 'All' ? `All (${cards.length})` : tab === 'Chemical' ? `Chemical (${chemicalCount})` : 'Organic (1)'}
                </button>
              ))}
            </div>
          </div>

          {plan && (
            <div className='fert-glass-card fert-balance-card'>
              <div className='fert-balance-header'>
                <span className='fert-balance-icon'>📊</span>
                <div>
                  <h4 className='fert-balance-title'>Your soil vs {plan.crop}'s needs</h4>
                  <p className='fert-balance-sub'>Ideal levels for {plan.crop}: N {plan.ideal.N} · P {plan.ideal.P} · K {plan.ideal.K} kg/ha · pH {plan.ideal.pH}</p>
                </div>
              </div>

              <div className='fert-bars-grid'>
                {NUTRIENTS.map((nu) => {
                  const pct = Math.min(100, Math.round((values[nu.key] / Math.max(plan.ideal[nu.key], 1)) * 100));
                  const st = STATUS_UI[plan.status[nu.key]];
                  return (
                    <div className='fert-bar-col' key={nu.key}>
                      <div className='fert-bar-meta'>
                        <span className='fert-bar-name'>{nu.name}</span>
                        <span className={`fert-bar-val ${st.cls}`}>
                          {values[nu.key]} / {plan.ideal[nu.key]} kg/ha
                        </span>
                      </div>
                      <div className='fert-bar-track'>
                        <div className={`fert-bar-fill ${nu.bar}`} style={{ width: `${Math.max(pct, 4)}%` }}></div>
                      </div>
                      <span className='fert-bar-tip'>
                        {plan.deficits[nu.key] > 0 ? `Short by ${plan.deficits[nu.key]} kg/ha` : 'Meets requirement'}
                      </span>
                    </div>
                  );
                })}
                <div className='fert-bar-col'>
                  <div className='fert-bar-meta'>
                    <span className='fert-bar-name'>Soil pH</span>
                    <span className={`fert-bar-val ${STATUS_UI[plan.status.pH]?.cls}`}>
                      {phVal} · {STATUS_UI[plan.status.pH]?.label}
                    </span>
                  </div>
                  <div className='fert-bar-track'>
                    <div className='fert-bar-fill bar-fill-ph' style={{ width: `${Math.min(100, Math.max(4, ((phVal - 3) / 8) * 100))}%` }}></div>
                  </div>
                  <span className='fert-bar-tip'>Best range for most crops: 6.0 – 7.5</span>
                </div>
              </div>
            </div>
          )}

          {plan && plan.advice.length > 0 && (
            <div className='fert-glass-card fert-summary-card'>
              <div className='fert-advice-box'>
                <span className='fert-advice-icon'>💡</span>
                <div className='fert-advice-body'>
                  <span className='fert-advice-title'>What your soil test says</span>
                  <ul className='fert-summary-list'>
                    {plan.advice.map((a, i) => (
                      <li key={i}>{a}</li>
                    ))}
                  </ul>
                  <p className='fert-advice-text'>
                    <strong>When to apply:</strong> {plan.timing}
                  </p>
                </div>
              </div>
            </div>
          )}

          {plan && plan.products.length === 0 && plan.amendments.length === 0 && (
            <div className='fa-alert success' style={{ marginBottom: 16 }}>
              <span>✅</span>
              <div>No chemical fertilizer is needed — your soil already meets {plan.crop}'s requirement.</div>
            </div>
          )}

          <div className='fert-cards-grid'>
            {visibleCards.map((c) => (
              <React.Fragment key={c.key}>{c.node}</React.Fragment>
            ))}
          </div>

          <div className='fert-glass-card fert-protocols-card'>
            <div className='fert-protocols-header'>
              <span className='fert-protocols-icon'>📖</span>
              <div>
                <h4 className='fert-protocols-title'>3 rules for best results</h4>
                <p className='fert-protocols-sub'>Save money and protect your yield</p>
              </div>
            </div>

            <div className='fert-protocols-grid'>
              <div className='fert-protocol-item'>
                <div className='fert-protocol-idx'>1</div>
                <div className='fert-protocol-text'>
                  <strong>Split urea into 2–3 doses:</strong> a single heavy dose is lost as gas and can burn young roots.
                </div>
              </div>
              <div className='fert-protocol-item'>
                <div className='fert-protocol-idx'>2</div>
                <div className='fert-protocol-text'>
                  <strong>Apply on moist soil:</strong> irrigate lightly after spreading so nutrients reach the roots.
                </div>
              </div>
              <div className='fert-protocol-item'>
                <div className='fert-protocol-idx'>3</div>
                <div className='fert-protocol-text'>
                  <strong>Re-test every 2–3 years:</strong> your Soil Health Card values change as you add fertilizer and compost.
                </div>
              </div>
            </div>
          </div>
        </main>
      </div>

      <Footer />
    </div>
  );
};

export default FertilizerRecommendation;
