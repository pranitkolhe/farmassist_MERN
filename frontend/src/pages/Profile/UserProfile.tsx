import React, { useCallback, useEffect, useState } from 'react';
import { useIonAlert, useIonRouter, useIonToast, useIonViewWillEnter } from '@ionic/react';
import Footer from '../../components/Footer';
import PageHeader from '../../components/PageHeader';
import API, { apiError } from '../../services/api';
import { clearSession } from '../../utils/auth';
import { INDIAN_STATES, LANGUAGES } from '../../utils/constants';
import { colorFor, formatDate, initials } from '../../utils/format';
import './UserProfile.css';

interface ProfileResponse {
  user: { _id: string; name: string; phone: string; email?: string; createdAt: string };
  profile: {
    state?: string;
    district?: string;
    farmArea?: string;
    languagePreference?: string;
    profileCompleted?: boolean;
  } | null;
  stats: {
    activeCrops: number;
    completedCrops: number;
    forumPosts: number;
    forumReplies: number;
    listings: number;
    schemesApplied: number;
    diseaseScans: number;
  };
}

interface FormState {
  name: string;
  state: string;
  district: string;
  farmArea: string;
  languagePreference: string;
}

const Profile: React.FC = () => {
  const router = useIonRouter();
  const [presentToast] = useIonToast();
  const [presentAlert] = useIonAlert();

  const [data, setData] = useState<ProfileResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<FormState>({ name: '', state: '', district: '', farmArea: '', languagePreference: 'English' });
  const [error, setError] = useState('');

  const setupMode = new URLSearchParams(window.location.search).get('setup') === '1' || (data !== null && !data.profile?.profileCompleted);

  const fillForm = (d: ProfileResponse) =>
    setForm({
      name: d.user.name || '',
      state: d.profile?.state || '',
      district: d.profile?.district || '',
      farmArea: d.profile?.farmArea || '',
      languagePreference: d.profile?.languagePreference || 'English',
    });

  const load = useCallback(async () => {
    try {
      const res = await API.get<ProfileResponse>('/profile');
      setData(res.data);
      fillForm(res.data);
      if (!res.data.profile?.profileCompleted) setEditing(true);
    } catch (err) {
      setError(apiError(err, 'Could not load your profile'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Stats change as the user adds crops, posts, etc.
  useIonViewWillEnter(() => {
    if (data) load();
  });

  const setField = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (form.name.trim().length < 3) return setError('Name must be at least 3 characters');
    if (!form.state || !form.district.trim()) return setError('State and district are required');
    if (!(Number(form.farmArea) > 0)) return setError('Enter your total farm area in acres');

    try {
      setSaving(true);
      const wasSetup = !data?.profile?.profileCompleted;
      await API.post('/profile', { ...form, farmArea: Number(form.farmArea) });
      localStorage.setItem('userName', form.name.trim());
      await load();
      setEditing(false);
      presentToast({ message: 'Profile saved', duration: 2000, color: 'success', position: 'top' });
      if (wasSetup) router.push('/home', 'root', 'replace');
    } catch (err) {
      setError(apiError(err, 'Failed to save profile'));
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = () =>
    presentAlert({
      header: 'Logout?',
      message: 'You will need your mobile number and password to login again.',
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        {
          text: 'Logout',
          role: 'destructive',
          handler: () => {
            clearSession();
            router.push('/login', 'root', 'replace');
          },
        },
      ],
    });

  if (loading) {
    return (
      <div className="fa-page pf-page">
        <PageHeader title="My Profile" />
        <div className="fa-container fa-container-narrow">
          <div className="fa-skeleton" style={{ height: 180, marginBottom: 16 }} />
          <div className="fa-skeleton" style={{ height: 260 }} />
        </div>
        <Footer />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="fa-page pf-page">
        <PageHeader title="My Profile" />
        <div className="fa-container fa-container-narrow">
          <div className="fa-alert error">{error || 'Profile unavailable'}</div>
          <button type="button" className="fa-btn fa-btn-primary" style={{ marginTop: 14 }} onClick={() => { setLoading(true); load(); }}>
            Retry
          </button>
        </div>
        <Footer />
      </div>
    );
  }

  const { user, profile, stats } = data;
  const location = [profile?.district, profile?.state].filter(Boolean).join(', ');

  const STATS = [
    { label: 'Crops growing', value: stats.activeCrops, icon: '🌱', url: '/add-crop' },
    { label: 'Harvested', value: stats.completedCrops, icon: '🌾', url: '/add-crop' },
    { label: 'Questions asked', value: stats.forumPosts, icon: '💬', url: '/community' },
    { label: 'Replies given', value: stats.forumReplies, icon: '🤝', url: '/community' },
    { label: 'Equipment listed', value: stats.listings, icon: '🚜', url: '/buy-sell' },
    { label: 'Schemes applied', value: stats.schemesApplied, icon: '📋', url: '/gov-schemes' },
    { label: 'Disease scans', value: stats.diseaseScans, icon: '📸', url: '/disease-detection' },
  ];

  return (
    <div className="fa-page pf-page">
      <PageHeader
        title={setupMode && !profile?.profileCompleted ? 'Complete your profile' : 'My Profile'}
        backTo={profile?.profileCompleted ? '/home' : false}
        actions={
          !editing && (
            <button type="button" className="fa-btn fa-btn-sm" onClick={() => { fillForm(data); setEditing(true); }}>
              ✏️ Edit
            </button>
          )
        }
      />

      <div className="fa-container fa-container-narrow">
        <section className="pf-hero fa-card">
          <div className="fa-avatar lg" style={{ background: colorFor(user._id) }}>
            {initials(user.name)}
          </div>
          <div className="pf-hero-text">
            <h2 className="pf-name">{user.name}</h2>
            <div className="pf-meta">
              {location && <span>📍 {location}</span>}
              {profile?.farmArea && <span>🌾 {profile.farmArea} acres</span>}
            </div>
            <div className="pf-since">FarmAssist member since {formatDate(user.createdAt, { month: 'long', year: 'numeric' })}</div>
          </div>
        </section>

        {editing ? (
          <form className="fa-card pf-form fa-fade-up" onSubmit={handleSave} noValidate>
            {!profile?.profileCompleted && (
              <div className="fa-alert info" style={{ marginBottom: 16 }}>
                <span>👋</span>
                <div>
                  Welcome to FarmAssist! Tell us about your farm so we can personalise weather, market prices and
                  scheme eligibility for you.
                </div>
              </div>
            )}
            {error && (
              <div className="fa-alert error" style={{ marginBottom: 14 }}>
                {error}
              </div>
            )}

            <div className="fa-field">
              <label className="fa-label">
                Full name<span className="req">*</span>
              </label>
              <input name="name" className="fa-input" value={form.name} onChange={setField} autoComplete="name" />
            </div>

            <div className="fa-row">
              <div className="fa-field">
                <label className="fa-label">
                  State<span className="req">*</span>
                </label>
                <select name="state" className="fa-select" value={form.state} onChange={setField}>
                  <option value="">Select state</option>
                  {INDIAN_STATES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div className="fa-field">
                <label className="fa-label">
                  District<span className="req">*</span>
                </label>
                <input name="district" className="fa-input" value={form.district} onChange={setField} placeholder="e.g. Nashik" />
              </div>
            </div>

            <div className="fa-row">
              <div className="fa-field">
                <label className="fa-label">
                  Total farm area (acres)<span className="req">*</span>
                </label>
                <input
                  name="farmArea"
                  type="number"
                  min="0"
                  step="0.1"
                  inputMode="decimal"
                  className="fa-input"
                  value={form.farmArea}
                  onChange={setField}
                  placeholder="e.g. 4"
                />
              </div>
              <div className="fa-field">
                <label className="fa-label">Preferred language</label>
                <select name="languagePreference" className="fa-select" value={form.languagePreference} onChange={setField}>
                  {LANGUAGES.map((l) => (
                    <option key={l} value={l}>{l}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="pf-form-actions">
              {profile?.profileCompleted && (
                <button type="button" className="fa-btn fa-btn-outline" onClick={() => { setEditing(false); setError(''); }}>
                  Cancel
                </button>
              )}
              <button type="submit" className="fa-btn fa-btn-primary" disabled={saving}>
                {saving && <span className="fa-spinner" />}
                {profile?.profileCompleted ? 'Save changes' : 'Save & continue'}
              </button>
            </div>
          </form>
        ) : (
          <>
            <div className="fa-section-title">Your activity</div>
            <div className="pf-stats">
              {STATS.map((s) => (
                <button key={s.label} type="button" className="pf-stat" onClick={() => router.push(s.url, 'forward')}>
                  <span className="pf-stat-icon">{s.icon}</span>
                  <span className="pf-stat-value">{s.value}</span>
                  <span className="pf-stat-label">{s.label}</span>
                </button>
              ))}
            </div>

            <div className="fa-section-title">Account</div>
            <div className="fa-card pf-list">
              <div className="pf-row">
                <span className="pf-row-icon">📞</span>
                <div className="pf-row-body">
                  <span className="pf-row-label">Mobile number</span>
                  <span className="pf-row-value">+91 {user.phone}</span>
                </div>
                <span className="fa-badge green">Verified</span>
              </div>
              <div className="pf-row">
                <span className="pf-row-icon">📧</span>
                <div className="pf-row-body">
                  <span className="pf-row-label">Email</span>
                  <span className="pf-row-value">{user.email || 'Not added'}</span>
                </div>
              </div>
              <div className="pf-row">
                <span className="pf-row-icon">🌐</span>
                <div className="pf-row-body">
                  <span className="pf-row-label">Language</span>
                  <span className="pf-row-value">{profile?.languagePreference || 'English'}</span>
                </div>
              </div>
              <button type="button" className="pf-row pf-row-btn" onClick={() => router.push('/change-password', 'forward')}>
                <span className="pf-row-icon">🔒</span>
                <div className="pf-row-body">
                  <span className="pf-row-label">Security</span>
                  <span className="pf-row-value">Change password</span>
                </div>
                <span className="pf-chevron">›</span>
              </button>
            </div>

            <button type="button" className="fa-btn fa-btn-danger fa-btn-block pf-logout" onClick={handleLogout}>
              🚪 Logout
            </button>
          </>
        )}
      </div>

      <Footer />
    </div>
  );
};

export default Profile;
