import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useIonAlert, useIonToast } from '@ionic/react';
import Footer from '../../components/Footer';
import PageHeader from '../../components/PageHeader';
import API, { apiError } from '../../services/api';
import { formatINR, timeAgo } from '../../utils/format';
import './BuySell.css';

interface EquipmentItem {
  _id: string;
  name: string;
  category: string;
  price: string;
  priceValue: number;
  quality: 'Excellent' | 'Good' | 'Fair';
  desc: string;
  location: string;
  seller: string;
  phone: string;
  icon: string;
  sold: boolean;
  createdAt: string;
  isMine: boolean;
}

interface ProfileResponse {
  user: { name: string; phone: string };
  profile: { district?: string; state?: string } | null;
}

const CATEGORIES = [
  { id: 'all', name: 'All', icon: '📦' },
  { id: 'tractor', name: 'Tractors', icon: '🚜' },
  { id: 'harvester', name: 'Harvesters', icon: '🌾' },
  { id: 'sprayer', name: 'Sprayers', icon: '💧' },
  { id: 'implement', name: 'Implements', icon: '🔧' },
  { id: 'irrigation', name: 'Irrigation', icon: '💦' },
  { id: 'other', name: 'Other', icon: '📦' },
];

const QUALITY_BADGE: Record<string, string> = { Excellent: 'green', Good: 'blue', Fair: 'amber' };

type View = 'available' | 'sold' | 'mine';

const BuySell: React.FC = () => {
  const [presentToast] = useIonToast();
  const [presentAlert] = useIonAlert();

  const [items, setItems] = useState<EquipmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [view, setView] = useState<View>('available');
  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'new' | 'low' | 'high'>('new');
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [defaults, setDefaults] = useState({ seller: '', phone: '', location: '' });
  const [form, setForm] = useState({ name: '', category: 'tractor', price: '', quality: 'Good', desc: '', location: '', phone: '', seller: '' });

  const toast = (message: string, color: 'success' | 'danger' = 'success') =>
    presentToast({ message, duration: 2200, color, position: 'top' });

  const load = useCallback(async () => {
    try {
      setLoadError('');
      const res = await API.get<EquipmentItem[]>('/equipment');
      setItems(res.data);
    } catch (err) {
      setLoadError(apiError(err, 'Could not load listings'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    API.get<ProfileResponse>('/profile')
      .then((r) =>
        setDefaults({
          seller: r.data.user.name,
          phone: r.data.user.phone,
          location: [r.data.profile?.district, r.data.profile?.state].filter(Boolean).join(', '),
        })
      )
      .catch(() => undefined);
  }, [load]);

  const openSell = () => {
    setForm({ name: '', category: 'tractor', price: '', quality: 'Good', desc: '', ...defaults });
    setShowModal(true);
  };

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const list = items.filter((i) => {
      if (view === 'available' && i.sold) return false;
      if (view === 'sold' && !i.sold) return false;
      if (view === 'mine' && !i.isMine) return false;
      if (category !== 'all' && i.category !== category) return false;
      if (term && !`${i.name} ${i.desc} ${i.location} ${i.seller}`.toLowerCase().includes(term)) return false;
      return true;
    });
    if (sort === 'low') list.sort((a, b) => a.priceValue - b.priceValue);
    if (sort === 'high') list.sort((a, b) => b.priceValue - a.priceValue);
    return list;
  }, [items, view, category, search, sort]);

  const counts = {
    available: items.filter((i) => !i.sold).length,
    sold: items.filter((i) => i.sold).length,
    mine: items.filter((i) => i.isMine).length,
  };

  const setField = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.name.trim().length < 3) return toast('Enter the equipment name', 'danger');
    if (!(Number(form.price.replace(/[^\d.]/g, '')) > 0)) return toast('Enter a valid price', 'danger');
    if (form.phone.replace(/\D/g, '').length < 10) return toast('Enter a valid contact number', 'danger');
    if (!form.location.trim()) return toast('Enter the location', 'danger');

    try {
      setSaving(true);
      const res = await API.post<{ equipment: EquipmentItem }>('/equipment', form);
      setItems((prev) => [res.data.equipment, ...prev]);
      setShowModal(false);
      setView('mine');
      toast('Your equipment is listed');
    } catch (err) {
      toast(apiError(err), 'danger');
    } finally {
      setSaving(false);
    }
  };

  const toggleSold = async (item: EquipmentItem) => {
    try {
      const res = await API.patch<{ equipment: EquipmentItem; message: string }>(`/equipment/${item._id}/sold`);
      setItems((prev) => prev.map((i) => (i._id === item._id ? res.data.equipment : i)));
      toast(res.data.message);
    } catch (err) {
      toast(apiError(err), 'danger');
    }
  };

  const remove = (item: EquipmentItem) =>
    presentAlert({
      header: 'Remove listing?',
      message: `"${item.name}" will no longer be visible to buyers.`,
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        {
          text: 'Remove',
          role: 'destructive',
          handler: async () => {
            try {
              await API.delete(`/equipment/${item._id}`);
              setItems((prev) => prev.filter((i) => i._id !== item._id));
              toast('Listing removed');
            } catch (err) {
              toast(apiError(err), 'danger');
            }
          },
        },
      ],
    });

  const digits = (phone: string) => phone.replace(/\D/g, '').slice(-10);

  return (
    <div className="fa-page bs-page">
      <PageHeader
        title="Buy & Sell"
        subtitle={`${counts.available} items available from farmers`}
        actions={
          <button type="button" className="fa-btn fa-btn-sm" onClick={openSell}>
            + Sell
          </button>
        }
      />

      <div className="fa-container">
        <div className="bs-toolbar">
          <div className="bs-search">
            <span>🔍</span>
            <input
              type="search"
              placeholder="Search tractors, sprayers, location…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select className="fa-select bs-sort" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label="Sort listings">
            <option value="new">Newest first</option>
            <option value="low">Price: low to high</option>
            <option value="high">Price: high to low</option>
          </select>
        </div>

        <div className="fa-chips bs-cats">
          {CATEGORIES.map((c) => (
            <button key={c.id} type="button" className={`fa-chip ${category === c.id ? 'active' : ''}`} onClick={() => setCategory(c.id)}>
              {c.icon} {c.name}
            </button>
          ))}
        </div>

        <div className="fa-tabs bs-tabs">
          <button type="button" className={`fa-tab ${view === 'available' ? 'active' : ''}`} onClick={() => setView('available')}>
            Available ({counts.available})
          </button>
          <button type="button" className={`fa-tab ${view === 'sold' ? 'active' : ''}`} onClick={() => setView('sold')}>
            Sold ({counts.sold})
          </button>
          <button type="button" className={`fa-tab ${view === 'mine' ? 'active' : ''}`} onClick={() => setView('mine')}>
            My listings ({counts.mine})
          </button>
        </div>

        {loading ? (
          <div className="fa-grid">
            {[0, 1, 2].map((i) => (
              <div key={i} className="fa-skeleton" style={{ height: 260 }} />
            ))}
          </div>
        ) : loadError ? (
          <div className="fa-alert error">
            {loadError}
            <button type="button" className="fa-btn fa-btn-sm fa-btn-outline" style={{ marginLeft: 'auto' }} onClick={load}>
              Retry
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="fa-empty">
            <div className="fa-empty-icon">🚜</div>
            <div className="fa-empty-title">
              {view === 'mine' ? "You haven't listed anything yet" : items.length ? 'No equipment matches' : 'No listings yet'}
            </div>
            <div className="fa-empty-text">
              {view === 'mine' || !items.length
                ? 'Sell tractors, implements, pumps or sprayers you no longer use to farmers nearby.'
                : 'Try another category or search term.'}
            </div>
            <button type="button" className="fa-btn fa-btn-primary" onClick={openSell}>
              + List equipment
            </button>
          </div>
        ) : (
          <div className="fa-grid">
            {filtered.map((item) => (
              <article key={item._id} className={`fa-card bs-card ${item.sold ? 'sold' : ''}`}>
                <div className="bs-card-top">
                  <div className="bs-icon">{item.icon || '📦'}</div>
                  <div className="bs-badges">
                    {item.isMine && <span className="fa-badge purple">Your listing</span>}
                    {item.sold ? (
                      <span className="fa-badge red">Sold</span>
                    ) : (
                      <span className={`fa-badge ${QUALITY_BADGE[item.quality] || ''}`}>{item.quality}</span>
                    )}
                  </div>
                </div>
                <h3 className="bs-name">{item.name}</h3>
                <div className="bs-price">{formatINR(item.priceValue || item.price)}</div>
                {item.desc && <p className="bs-desc">{item.desc}</p>}
                <div className="bs-meta">
                  <span>👤 {item.seller}</span>
                  <span>📍 {item.location}</span>
                  <span>🕒 {timeAgo(item.createdAt)}</span>
                </div>
                <div className="bs-actions">
                  {item.isMine ? (
                    <>
                      <button type="button" className="fa-btn fa-btn-secondary fa-btn-sm" onClick={() => toggleSold(item)}>
                        {item.sold ? '↺ Mark available' : '✓ Mark sold'}
                      </button>
                      <button type="button" className="fa-icon-btn danger" onClick={() => remove(item)} aria-label="Remove listing">
                        🗑
                      </button>
                    </>
                  ) : !item.sold ? (
                    <>
                      <a className="fa-btn fa-btn-primary fa-btn-sm" href={`tel:+91${digits(item.phone)}`}>
                        📞 Call
                      </a>
                      <a
                        className="fa-btn fa-btn-outline fa-btn-sm"
                        href={`https://wa.me/91${digits(item.phone)}?text=${encodeURIComponent(`Hi, I saw your ${item.name} on FarmAssist. Is it still available?`)}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        💬 WhatsApp
                      </a>
                    </>
                  ) : (
                    <span className="fa-hint">This item has been sold</span>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {showModal && (
        <div className="fa-modal-overlay" onClick={() => setShowModal(false)}>
          <form className="fa-modal" onClick={(e) => e.stopPropagation()} onSubmit={submit} noValidate>
            <div className="fa-modal-head">
              <span className="fa-modal-title">Sell equipment</span>
              <button type="button" className="fa-icon-btn" onClick={() => setShowModal(false)} aria-label="Close">
                ✕
              </button>
            </div>
            <div className="fa-modal-body">
              <div className="fa-field">
                <label className="fa-label">
                  Equipment name<span className="req">*</span>
                </label>
                <input name="name" className="fa-input" placeholder="e.g. Mahindra 575 DI Tractor" value={form.name} onChange={setField} autoFocus />
              </div>
              <div className="fa-row">
                <div className="fa-field">
                  <label className="fa-label">Category</label>
                  <select name="category" className="fa-select" value={form.category} onChange={setField}>
                    {CATEGORIES.filter((c) => c.id !== 'all').map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div className="fa-field">
                  <label className="fa-label">Condition</label>
                  <select name="quality" className="fa-select" value={form.quality} onChange={setField}>
                    <option value="Excellent">Excellent</option>
                    <option value="Good">Good</option>
                    <option value="Fair">Fair</option>
                  </select>
                </div>
              </div>
              <div className="fa-field">
                <label className="fa-label">
                  Price (₹)<span className="req">*</span>
                </label>
                <input name="price" className="fa-input" inputMode="numeric" placeholder="e.g. 450000" value={form.price} onChange={setField} />
                {Number(form.price.replace(/[^\d.]/g, '')) > 0 && <span className="fa-hint">Shown as {formatINR(form.price)}</span>}
              </div>
              <div className="fa-field">
                <label className="fa-label">Description</label>
                <textarea name="desc" className="fa-textarea" rows={3} placeholder="Model year, hours used, condition, accessories…" value={form.desc} onChange={setField} />
              </div>
              <div className="fa-row">
                <div className="fa-field">
                  <label className="fa-label">
                    Contact number<span className="req">*</span>
                  </label>
                  <input name="phone" className="fa-input" inputMode="tel" value={form.phone} onChange={setField} />
                </div>
                <div className="fa-field">
                  <label className="fa-label">
                    Location<span className="req">*</span>
                  </label>
                  <input name="location" className="fa-input" value={form.location} onChange={setField} />
                </div>
              </div>
            </div>
            <div className="fa-modal-foot">
              <button type="button" className="fa-btn fa-btn-outline" onClick={() => setShowModal(false)}>
                Cancel
              </button>
              <button type="submit" className="fa-btn fa-btn-primary" disabled={saving}>
                {saving && <span className="fa-spinner" />} Post listing
              </button>
            </div>
          </form>
        </div>
      )}

      <Footer />
    </div>
  );
};

export default BuySell;
