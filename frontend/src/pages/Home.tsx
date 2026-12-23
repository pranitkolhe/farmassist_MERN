import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useIonRouter, useIonViewWillEnter } from '@ionic/react';
import './Home.css';
import Footer from '../components/Footer';
import API from '../services/api';
import { getPosition } from '../utils/geo';
import { getUserName } from '../utils/auth';
import { formatDate, greeting, relativeDay, timeAgo, weatherInfo } from '../utils/format';

interface DashboardAlert {
  type: string;
  severity: 'warning' | 'info';
  icon: string;
  text: string;
  time: string | null;
  link?: string;
}

interface DashboardTask {
  id: string;
  crop: string;
  type: string;
  label: string;
  stage?: string;
  date: string;
  overdue: boolean;
}

interface Dashboard {
  user: { name: string };
  profile: { state?: string; district?: string; farmArea?: string; completed?: boolean } | null;
  season: string;
  stats: { activeCrops: number; completedCrops: number; pendingTasks: number; overdueTasks: number; schemesApplied: number };
  activeCrops: { id: string; name: string; stage: string; area: number; unit: string }[];
  tasks: DashboardTask[];
  alerts: DashboardAlert[];
}

interface WeatherData {
  location: string;
  current: { temperature: number; humidity: number; windspeed: number; weathercode: number };
  daily: { precipitation_probability_max: number[]; temperature_2m_max: number[]; temperature_2m_min: number[] };
  alerts: { type: string; title: string; description: string }[];
}

const TASK_ICON: Record<string, string> = { fertilizer: '🌿', irrigation: '💧', pest_check: '🐛', harvest: '🌾' };

const FEATURES = [
  { icon: '🌱', title: 'Crop Calendar', sub: 'Sowing & harvest timeline', color: '#16A34A', bg: '#DCFCE7', url: '/crop-calendar' },
  { icon: '🧪', title: 'Fertilizer Guide', sub: 'Exact dose for your soil', color: '#2563EB', bg: '#DBEAFE', url: '/fertilizer' },
  { icon: '📸', title: 'Disease Detection', sub: 'AI leaf scan & treatment', color: '#DC2626', bg: '#FEE2E2', url: '/disease-detection' },
  { icon: '🌤️', title: 'Weather', sub: 'Forecast & farm advisory', color: '#0284C7', bg: '#E0F2FE', url: '/weather' },
  { icon: '📈', title: 'Yield Prediction', sub: 'Expected harvest', color: '#7C3AED', bg: '#EDE9FE', url: '/yeild-prediction' },
  { icon: '💰', title: 'Market Prices', sub: 'Live mandi rates', color: '#CA8A04', bg: '#FEF9C3', url: '/market-price' },
  { icon: '📋', title: 'Gov. Schemes', sub: 'Subsidies & insurance', color: '#4F46E5', bg: '#E0E7FF', url: '/gov-schemes' },
  { icon: '🛒', title: 'Buy & Sell', sub: 'Equipment marketplace', color: '#0D9488', bg: '#CCFBF1', url: '/buy-sell' },
  { icon: '👥', title: 'Community', sub: 'Ask farmers & experts', color: '#E11D48', bg: '#FFE4E6', url: '/community' },
  { icon: '📄', title: 'Crop Reports', sub: 'Download a professional report', color: '#0F4A1E', bg: '#DCFCE7', url: '/crop-reports' },
];

const Home: React.FC = () => {
  const router = useIonRouter();
  const [dash, setDash] = useState<Dashboard | null>(null);
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [weatherError, setWeatherError] = useState('');
  const [loading, setLoading] = useState(true);

  const userName = dash?.user?.name || getUserName();
  const greet = greeting();
  const today = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  const loadDashboard = useCallback(async () => {
    try {
      const res = await API.get<Dashboard>('/dashboard');
      setDash(res.data);
      if (res.data.user?.name) localStorage.setItem('userName', res.data.user.name);
    } catch (e) {
      console.error('Dashboard load failed', e);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadWeather = useCallback(async () => {
    setWeatherError('');
    const pos = await getPosition(6000);
    try {
      const res = await API.get<WeatherData>('/weather', {
        params: pos ? { latitude: pos.lat, longitude: pos.lon } : {},
      });
      setWeather(res.data);
    } catch {
      setWeatherError('Weather unavailable');
    }
  }, []);

  useEffect(() => {
    loadWeather();
  }, [loadWeather]);

  // Refresh counts and alerts every time the user returns to Home
  useIonViewWillEnter(() => {
    loadDashboard();
  });

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const rainToday = weather?.daily?.precipitation_probability_max?.[0];
  const cond = weatherInfo(weather?.current?.weathercode);
  const weatherSummary = useMemo(() => {
    if (!weather) return weatherError || 'Fetching weather…';
    if ((rainToday ?? 0) >= 70) return 'Heavy rain likely — hold irrigation and spraying';
    if ((rainToday ?? 0) >= 40) return 'Chance of rain today — plan field work early';
    if ((weather.current.windspeed ?? 0) > 18) return 'Windy — avoid spraying today';
    return `${cond.text} — good day for field work`;
  }, [weather, weatherError, rainToday, cond.text]);

  // Weather warnings first, then farm alerts from the dashboard
  const alerts: DashboardAlert[] = useMemo(() => {
    const wx: DashboardAlert[] = (weather?.alerts || []).map((a) => ({
      type: 'weather',
      severity: a.type === 'warning' ? 'warning' : 'info',
      icon: a.type === 'warning' ? '⛈️' : '🌦️',
      text: `${a.title}. ${a.description}`,
      time: null,
      link: '/weather',
    }));
    return [...wx, ...(dash?.alerts || [])];
  }, [weather, dash]);

  const go = (url: string) => router.push(url, 'forward');
  const temp = weather ? `${Math.round(weather.current.temperature)}°C` : '--';

  return (
    <div className="h-root">
      {/* ── TOPBAR ── */}
      <nav className="h-topbar">
        <div className="h-brand">
          <div className="h-brand-leaf">🌾</div>
          <span className="h-brand-name">FarmAssist</span>
        </div>
        <div className="h-topbar-right">
          <span className="h-topbar-date">{today}</span>
          <button type="button" className="h-avatar" onClick={() => go('/profile')} aria-label="Open profile">
            {userName.charAt(0).toUpperCase()}
          </button>
        </div>
      </nav>

      {/* ── HERO ── */}
      <div className="h-hero">
        <div className="h-hero-inner">
          <div className="h-hero-left">
            <div className="h-greeting-row">
              <span className="h-greet-icon">{greet.icon}</span>
              <span className="h-greet-tag">{greet.text}</span>
              {dash?.season && <span className="h-season-tag">{dash.season} season</span>}
            </div>
            <h1 className="h-hero-title">
              Welcome back,
              <br />
              <em>{userName}!</em>
            </h1>
            <p className="h-hero-sub">
              {loading
                ? 'Loading your farm overview…'
                : dash?.stats.overdueTasks
                  ? `You have ${dash.stats.overdueTasks} overdue farm task${dash.stats.overdueTasks > 1 ? 's' : ''}. Let's catch up.`
                  : dash?.stats.activeCrops
                    ? `${dash.stats.activeCrops} crop${dash.stats.activeCrops > 1 ? 's' : ''} growing${dash.profile?.district ? ` in ${dash.profile.district}` : ''}. ${dash.stats.pendingTasks ? `${dash.stats.pendingTasks} task${dash.stats.pendingTasks > 1 ? 's' : ''} this week.` : 'No tasks due this week.'}`
                    : 'Add your first crop to get a personalised farm plan.'}
            </p>
          </div>

          <div className="h-stat-pills">
            <button type="button" className="h-stat-pill" onClick={() => go('/add-crop')}>
              <span className="h-stat-icon">🌱</span>
              <div>
                <div className="h-stat-val">{dash?.stats.activeCrops ?? '–'}</div>
                <div className="h-stat-lbl">Active crops</div>
              </div>
            </button>
            <button type="button" className="h-stat-pill" onClick={() => go('/crop-calendar')}>
              <span className="h-stat-icon">📅</span>
              <div>
                <div className="h-stat-val">{dash?.stats.pendingTasks ?? '–'}</div>
                <div className="h-stat-lbl">Tasks this week</div>
              </div>
            </button>
            <button type="button" className="h-stat-pill" onClick={() => go('/weather')}>
              <span className="h-stat-icon">{weather ? cond.icon : '🌡️'}</span>
              <div>
                <div className="h-stat-val">{temp}</div>
                <div className="h-stat-lbl">Local temp</div>
              </div>
            </button>
          </div>
        </div>
      </div>

      {/* ── BODY ── */}
      <div className="h-body">
        <div className="h-left">
          {/* Upcoming tasks */}
          <div className="h-tasks-card">
            <div className="h-alerts-header">
              <span className="h-alerts-title">📅 Upcoming farm tasks</span>
              <button type="button" className="h-link-btn" onClick={() => go('/crop-calendar')}>
                Open calendar →
              </button>
            </div>
            {loading ? (
              <div className="h-task-skel" />
            ) : dash?.tasks?.length ? (
              dash.tasks.map((t) => (
                <button key={t.id} type="button" className="h-task-row" onClick={() => go('/crop-calendar')}>
                  <span className="h-task-icon">{TASK_ICON[t.type] || '📌'}</span>
                  <span className="h-task-body">
                    <span className="h-task-title">
                      {t.label} · {t.crop}
                    </span>
                    <span className="h-task-sub">{t.stage}</span>
                  </span>
                  <span className={`h-task-when ${t.overdue ? 'overdue' : ''}`}>{relativeDay(t.date)}</span>
                </button>
              ))
            ) : (
              <div className="h-task-empty">
                {dash?.stats.activeCrops
                  ? 'No tasks due in the next 7 days. Generate a schedule in the Crop Calendar to get reminders.'
                  : 'Add a crop and generate its calendar to see irrigation, fertilizer and harvest reminders here.'}
              </div>
            )}
          </div>

          <div className="h-sec-label">All Features</div>

          <div className="h-feat-grid">
            {FEATURES.map((f) => (
              <button
                key={f.url}
                className="h-feat-card"
                style={{ '--feat-color': f.color, '--feat-bg': f.bg } as React.CSSProperties}
                onClick={() => go(f.url)}
              >
                <div className="h-feat-top">
                  <div className="h-feat-icon">{f.icon}</div>
                  <span className="h-feat-arrow">↗</span>
                </div>
                <div className="h-feat-title">{f.title}</div>
                <div className="h-feat-sub">{f.sub}</div>
              </button>
            ))}
          </div>
        </div>

        {/* ── SIDEBAR ── */}
        <aside className="h-sidebar">
          <button type="button" className="h-weather-card" onClick={() => go('/weather')}>
            <div className="h-weather-loc">📍 {weather?.location || (weatherError ? 'Location unavailable' : 'Locating…')}</div>
            <div className="h-weather-temp">
              {temp} <span className="h-weather-icon">{weather ? cond.icon : ''}</span>
            </div>
            <div className="h-weather-desc">{weatherSummary}</div>
            <div className="h-weather-row">
              <div className="h-weather-item">
                <strong>{weather ? `${Math.round(weather.current.humidity)}%` : '--'}</strong>Humidity
              </div>
              <div className="h-weather-item">
                <strong>{weather ? `${Math.round(weather.current.windspeed)} km/h` : '--'}</strong>Wind
              </div>
              <div className="h-weather-item">
                <strong>{rainToday !== undefined ? `${rainToday}%` : '--'}</strong>Rain
              </div>
            </div>
          </button>

          <div className="h-alerts-panel">
            <div className="h-alerts-header">
              <span className="h-alerts-title">Alerts for you</span>
              {alerts.length > 0 && <span className="h-alerts-badge">{alerts.length}</span>}
            </div>
            {alerts.length === 0 && !loading && (
              <div className="h-task-empty">All clear — no alerts right now. 🌿</div>
            )}
            {alerts.map((a, i) => (
              <button
                key={i}
                type="button"
                className="h-alert-row"
                onClick={() => a.link && go(a.link)}
              >
                <div className={`h-alert-icon-wrap ${a.severity === 'warning' ? 'warn' : ''}`}>{a.icon}</div>
                <div className="h-alert-body">
                  <p className="h-alert-text">{a.text}</p>
                  {a.time && <p className="h-alert-time">{a.type === 'task' ? relativeDay(a.time) : timeAgo(a.time)}</p>}
                </div>
              </button>
            ))}
          </div>

          <div className="h-summary-card">
            <p className="h-summary-title">Farm summary</p>
            <div className="h-summary-row">
              <span className="h-sum-key">Location</span>
              <span className="h-sum-val">
                {[dash?.profile?.district, dash?.profile?.state].filter(Boolean).join(', ') || '—'}
              </span>
            </div>
            <div className="h-summary-divider" />
            <div className="h-summary-row">
              <span className="h-sum-key">Total farm area</span>
              <span className="h-sum-val">{dash?.profile?.farmArea ? `${dash.profile.farmArea} acres` : '—'}</span>
            </div>
            <div className="h-summary-divider" />
            <div className="h-summary-row">
              <span className="h-sum-key">Crops growing</span>
              <span className="h-sum-val h-sum-green">
                {dash?.activeCrops?.length ? dash.activeCrops.map((c) => c.name).join(', ') : 'None yet'}
              </span>
            </div>
            <div className="h-summary-divider" />
            <div className="h-summary-row">
              <span className="h-sum-key">Harvested</span>
              <span className="h-sum-val">{dash?.stats.completedCrops ?? 0} crops</span>
            </div>
            {dash?.profile && !dash.profile.completed && (
              <button className="h-cta-btn secondary" onClick={() => go('/profile?setup=1')}>
                Complete your profile
              </button>
            )}
            <button className="h-cta-btn" onClick={() => go('/add-crop')}>
              + Add New Crop
            </button>
            <p className="h-summary-foot">Updated {formatDate(new Date(), { hour: '2-digit', minute: '2-digit' })}</p>
          </div>
        </aside>
      </div>

      <Footer />
    </div>
  );
};

export default Home;
