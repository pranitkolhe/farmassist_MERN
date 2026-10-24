import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useIonRouter, useIonToast } from '@ionic/react';
import Footer from '../../components/Footer';
import PageHeader from '../../components/PageHeader';
import API, { apiError } from '../../services/api';
import { formatDate } from '../../utils/format';
import './GovernmentSchemes.css';

interface Scheme {
  _id: string;
  name: string;
  fullName: string;
  description: string;
  amount?: string;
  eligibility: string[];
  benefits: string[];
  timing?: string;
  applyButton: boolean;
  applyLink?: string;
  icon: string;
  iconColor?: string;
  type: string;
  eligible: boolean | null;
  reasons: string[];
  applied: boolean;
  appliedDate: string | null;
  applicationStatus: string | null;
}

const TABS = ['All', 'Eligible', 'Subsidies', 'Applied'] as const;
type Tab = (typeof TABS)[number];

const TYPE_LABEL: Record<string, string> = {
  'income-support': 'Income support',
  insurance: 'Insurance',
  credit: 'Credit',
  advisory: 'Advisory',
  subsidy: 'Subsidy',
  'capacity-building': 'Training',
};

const GovernmentSchemes: React.FC = () => {
  const router = useIonRouter();
  const [presentToast] = useIonToast();

  const [schemes, setSchemes] = useState<Scheme[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [tab, setTab] = useState<Tab>('All');
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setLoadError('');
      const res = await API.get<Scheme[]>('/schemes');
      setSchemes(res.data);
    } catch (err) {
      setLoadError(apiError(err, 'Could not load schemes'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const counts = useMemo(
    () => ({
      All: schemes.length,
      Eligible: schemes.filter((s) => s.eligible).length,
      Subsidies: schemes.filter((s) => s.type === 'subsidy').length,
      Applied: schemes.filter((s) => s.applied).length,
    }),
    [schemes]
  );

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return schemes
      .filter((s) => {
        if (tab === 'Eligible' && !s.eligible) return false;
        if (tab === 'Subsidies' && s.type !== 'subsidy') return false;
        if (tab === 'Applied' && !s.applied) return false;
        if (!term) return true;
        return [s.name, s.fullName, s.description, ...(s.eligibility || []), ...(s.benefits || [])]
          .join(' ')
          .toLowerCase()
          .includes(term);
      })
      .sort((a, b) => Number(b.eligible === true) - Number(a.eligible === true));
  }, [schemes, tab, search]);

  const needsProfile = schemes.some((s) => s.eligible === null);

  const apply = async (scheme: Scheme) => {
    if (scheme.applyLink) window.open(scheme.applyLink, '_blank', 'noopener');
    if (scheme.applied) return;
    try {
      await API.post('/schemes/apply', { schemeId: scheme._id });
      setSchemes((prev) =>
        prev.map((s) => (s._id === scheme._id ? { ...s, applied: true, appliedDate: new Date().toISOString(), applicationStatus: 'Applied' } : s))
      );
      presentToast({ message: `${scheme.name} added to your applications`, duration: 2200, color: 'success', position: 'top' });
    } catch (err) {
      presentToast({ message: apiError(err), duration: 2200, color: 'danger', position: 'top' });
    }
  };

  const withdraw = async (scheme: Scheme) => {
    try {
      await API.delete(`/schemes/apply/${scheme._id}`);
      setSchemes((prev) => prev.map((s) => (s._id === scheme._id ? { ...s, applied: false, appliedDate: null } : s)));
    } catch (err) {
      presentToast({ message: apiError(err), duration: 2200, color: 'danger', position: 'top' });
    }
  };

  return (
    <div className="fa-page gs-page">
      <PageHeader title="Government Schemes" subtitle="Subsidies, insurance & credit for farmers" />

      <div className="fa-container fa-container-narrow">
        {!loading && !loadError && (
          needsProfile ? (
            <button type="button" className="gs-banner warn" onClick={() => router.push('/profile?setup=1', 'forward')}>
              <span className="gs-banner-icon">📝</span>
              <span>
                <strong>Check your eligibility</strong>
                <span className="gs-banner-sub">Add your farm area in your profile to see which schemes you qualify for →</span>
              </span>
            </button>
          ) : (
            <div className="gs-banner">
              <span className="gs-banner-icon">🎯</span>
              <span>
                <strong>
                  You may be eligible for {counts.Eligible} of {counts.All} schemes
                </strong>
                <span className="gs-banner-sub">
                  Based on your farm area and crops. {counts.Applied ? `${counts.Applied} application${counts.Applied > 1 ? 's' : ''} tracked.` : ''}
                </span>
              </span>
            </div>
          )
        )}

        <div className="gs-search">
          <span>🔍</span>
          <input type="search" placeholder="Search schemes, benefits…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>

        <div className="fa-tabs gs-tabs">
          {TABS.map((t) => (
            <button key={t} type="button" className={`fa-tab ${tab === t ? 'active' : ''}`} onClick={() => setTab(t)}>
              {t === 'Eligible' ? 'For you' : t === 'Applied' ? 'My applications' : t} ({counts[t]})
            </button>
          ))}
        </div>

        {loading ? (
          [0, 1, 2].map((i) => <div key={i} className="fa-skeleton" style={{ height: 180, marginBottom: 12 }} />)
        ) : loadError ? (
          <div className="fa-alert error">
            {loadError}
            <button type="button" className="fa-btn fa-btn-sm fa-btn-outline" style={{ marginLeft: 'auto' }} onClick={load}>
              Retry
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="fa-empty">
            <div className="fa-empty-icon">📋</div>
            <div className="fa-empty-title">
              {tab === 'Applied' ? 'No applications yet' : schemes.length ? 'No schemes match' : 'No schemes available'}
            </div>
            <div className="fa-empty-text">
              {tab === 'Applied'
                ? 'Schemes you apply for from FarmAssist are tracked here.'
                : schemes.length
                  ? 'Try another tab or search term.'
                  : 'Run the scheme seed script on the server to load scheme data.'}
            </div>
          </div>
        ) : (
          <div className="gs-list">
            {filtered.map((s) => {
              const open = expanded === s._id;
              return (
                <article key={s._id} className={`fa-card gs-card ${s.eligible ? 'eligible' : ''}`}>
                  <div className="gs-card-head">
                    <div className="gs-icon" style={{ color: s.iconColor }}>
                      {s.icon}
                    </div>
                    <div className="gs-title-wrap">
                      <h3 className="gs-name">{s.name}</h3>
                      <div className="gs-full">{s.fullName}</div>
                    </div>
                    <span className="fa-badge">{TYPE_LABEL[s.type] || s.type}</span>
                  </div>

                  <p className="gs-desc">{s.description}</p>

                  <div className="gs-tags">
                    {s.amount && <span className="gs-amount">💰 {s.amount}</span>}
                    {s.timing && <span className="gs-timing">⏰ {s.timing}</span>}
                  </div>

                  {s.eligible !== null && (
                    <div className={`gs-elig ${s.eligible ? 'yes' : 'no'}`}>
                      <strong>{s.eligible ? '✓ You appear eligible' : '✕ Not eligible yet'}</strong>
                      {s.reasons?.length > 0 && <span>{s.reasons.join(' · ')}</span>}
                    </div>
                  )}

                  {open && (
                    <div className="gs-details fa-fade-up">
                      <div>
                        <div className="gs-sub-title">Who can apply</div>
                        <ul>
                          {s.eligibility?.map((e, i) => (
                            <li key={i}>✓ {e}</li>
                          ))}
                        </ul>
                      </div>
                      <div>
                        <div className="gs-sub-title">Benefits</div>
                        <ul>
                          {s.benefits?.map((b, i) => (
                            <li key={i}>• {b}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  )}

                  <div className="gs-actions">
                    <button type="button" className="fa-btn fa-btn-outline fa-btn-sm" onClick={() => setExpanded(open ? null : s._id)}>
                      {open ? 'Hide details' : 'View details'}
                    </button>
                    {s.applied ? (
                      <>
                        <span className="fa-badge green gs-applied">Applied {formatDate(s.appliedDate, { day: 'numeric', month: 'short' })}</span>
                        <button type="button" className="gs-link" onClick={() => withdraw(s)}>
                          Undo
                        </button>
                      </>
                    ) : (
                      s.applyButton && (
                        <button type="button" className="fa-btn fa-btn-primary fa-btn-sm" onClick={() => apply(s)}>
                          Apply on official site ↗
                        </button>
                      )
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      <Footer />
    </div>
  );
};

export default GovernmentSchemes;
