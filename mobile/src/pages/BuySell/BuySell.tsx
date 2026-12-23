import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import * as Linking from 'expo-linking';
import API, { apiError } from '../../services/api';
import { colors } from '../../theme/colors';
import { styles } from '../../theme/styles';
import PageHeader from '../../components/PageHeader';
import Loading from '../../components/Loading';
import ErrorCard from '../../components/ErrorCard';
import EmptyState from '../../components/EmptyState';
import { formatINR, timeAgo } from '../../utils/format';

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

const QUALITY_COLOR: Record<string, string> = { Excellent: colors.greenMid, Good: colors.blue, Fair: colors.amber };
const QUALITY_BG: Record<string, string> = { Excellent: colors.greenPale, Good: colors.blueBg, Fair: colors.amberBg };

type ListingView = 'available' | 'sold' | 'mine';
type Sort = 'new' | 'low' | 'high';

const SORTS: { id: Sort; label: string }[] = [
  { id: 'new', label: 'Newest first' },
  { id: 'low', label: 'Price: low to high' },
  { id: 'high', label: 'Price: high to low' },
];

export default function BuySell() {
  const [items, setItems] = useState<EquipmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [view, setView] = useState<ListingView>('available');
  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<Sort>('new');
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [defaults, setDefaults] = useState({ seller: '', phone: '', location: '' });
  const [form, setForm] = useState({
    name: '',
    category: 'tractor',
    price: '',
    quality: 'Good',
    desc: '',
    location: '',
    phone: '',
    seller: '',
  });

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
        }),
      )
      .catch(() => undefined);
  }, [load]);

  // Refresh listings every time the user returns (website: useIonViewWillEnter).
  useFocusEffect(useCallback(() => { load(); }, [load]));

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

  const setField = (name: keyof typeof form, value: string) => setForm((prev) => ({ ...prev, [name]: value }));

  const submit = async () => {
    if (form.name.trim().length < 3) return Alert.alert('Enter the equipment name');
    if (!(Number(form.price.replace(/[^\d.]/g, '')) > 0)) return Alert.alert('Enter a valid price');
    if (form.phone.replace(/\D/g, '').length < 10) return Alert.alert('Enter a valid contact number');
    if (!form.location.trim()) return Alert.alert('Enter the location');

    try {
      setSaving(true);
      const res = await API.post<{ equipment: EquipmentItem }>('/equipment', form);
      setItems((prev) => [res.data.equipment, ...prev]);
      setShowModal(false);
      setView('mine');
      Alert.alert('Listed', 'Your equipment is listed');
    } catch (err) {
      Alert.alert('Could not list equipment', apiError(err));
    } finally {
      setSaving(false);
    }
  };

  const toggleSold = async (item: EquipmentItem) => {
    try {
      const res = await API.patch<{ equipment: EquipmentItem; message: string }>(`/equipment/${item._id}/sold`);
      setItems((prev) => prev.map((i) => (i._id === item._id ? res.data.equipment : i)));
      Alert.alert(res.data.message || 'Updated');
    } catch (err) {
      Alert.alert('Could not update listing', apiError(err));
    }
  };

  const remove = (item: EquipmentItem) =>
    Alert.alert('Remove listing?', `"${item.name}" will no longer be visible to buyers.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            await API.delete(`/equipment/${item._id}`);
            setItems((prev) => prev.filter((i) => i._id !== item._id));
            Alert.alert('Listing removed');
          } catch (err) {
            Alert.alert('Could not remove listing', apiError(err));
          }
        },
      },
    ]);

  const digits = (phone: string) => phone.replace(/\D/g, '').slice(-10);

  const contact = async (url: string, failMsg: string) => {
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert('Could not open link', failMsg);
    }
  };

  if (loading && items.length === 0) return <Loading text="Loading equipment listings…" />;

  const emptyTitle =
    view === 'mine' ? "You haven't listed anything yet" : items.length ? 'No equipment matches' : 'No listings yet';
  const emptyText =
    view === 'mine' || !items.length
      ? 'Sell tractors, implements, pumps or sprayers you no longer use to farmers nearby.'
      : 'Try another category or search term.';

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.scrollContent}>
      <PageHeader
        title="Buy & Sell"
        subtitle={`${counts.available} items available from farmers`}
        actions={
          <Pressable style={s.sellBtn} onPress={openSell}>
            <Text style={s.sellBtnText}>+ Sell</Text>
          </Pressable>
        }
      />

      <View style={s.searchWrap}>
        <Text style={s.searchIcon}>🔍</Text>
        <TextInput
          style={s.searchInput}
          placeholder="Search tractors, sprayers, location…"
          value={search}
          onChangeText={setSearch}
          returnKeyType="search"
          clearButtonMode="while-editing"
        />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.sortRow} contentContainerStyle={s.chipRow}>
        {SORTS.map((o) => (
          <Pressable key={o.id} style={[s.chip, sort === o.id && s.chipActive]} onPress={() => setSort(o.id)}>
            <Text style={[s.chipText, sort === o.id && s.chipTextActive]}>{o.label}</Text>
          </Pressable>
        ))}
      </ScrollView>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.catRow} contentContainerStyle={s.chipRow}>
        {CATEGORIES.map((c) => (
          <Pressable key={c.id} style={[s.chip, category === c.id && s.chipActive]} onPress={() => setCategory(c.id)}>
            <Text style={[s.chipText, category === c.id && s.chipTextActive]}>
              {c.icon} {c.name}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      <View style={s.tabs}>
        {(
          [
            { id: 'available', label: `Available (${counts.available})` },
            { id: 'sold', label: `Sold (${counts.sold})` },
            { id: 'mine', label: `My listings (${counts.mine})` },
          ] as { id: ListingView; label: string }[]
        ).map((t) => (
          <Pressable key={t.id} style={[s.tab, view === t.id && s.tabActive]} onPress={() => setView(t.id)}>
            <Text style={[s.tabText, view === t.id && s.tabTextActive]}>{t.label}</Text>
          </Pressable>
        ))}
      </View>

      {loadError ? (
        <ErrorCard message={loadError} onRetry={load} />
      ) : filtered.length === 0 ? (
        <View>
          <EmptyState icon="🚜" text={`${emptyTitle}
${emptyText}`} />
          <Pressable style={styles.primaryButton} onPress={openSell}>
            <Text style={styles.primaryButtonText}>+ List equipment</Text>
          </Pressable>
        </View>
      ) : (
        filtered.map((item) => (
          <View key={item._id} style={[styles.card, item.sold && s.cardSold]}>
            <View style={s.cardTop}>
              <Text style={s.itemIcon}>{item.icon || '📦'}</Text>
              <View style={s.badges}>
                {item.isMine ? <Text style={[s.badge, s.badgeMine]}>Your listing</Text> : null}
                {item.sold ? (
                  <Text style={[s.badge, s.badgeSold]}>Sold</Text>
                ) : (
                  <Text style={[s.badge, { backgroundColor: QUALITY_BG[item.quality] || colors.greenBg, color: QUALITY_COLOR[item.quality] || colors.ink }]}>
                    {item.quality}
                  </Text>
                )}
              </View>
            </View>
            <Text style={s.itemName}>{item.name}</Text>
            <Text style={s.itemPrice}>{formatINR(item.priceValue || item.price)}</Text>
            {item.desc ? <Text style={s.itemDesc}>{item.desc}</Text> : null}
            <Text style={styles.mutedText}>👤 {item.seller}</Text>
            <Text style={styles.mutedText}>📍 {item.location}</Text>
            <Text style={styles.mutedText}>🕒 {timeAgo(item.createdAt)}</Text>
            <View style={s.actions}>
              {item.isMine ? (
                <>
                  <Pressable style={styles.secondaryButton} onPress={() => toggleSold(item)}>
                    <Text style={styles.secondaryButtonText}>{item.sold ? '↺ Mark available' : '✓ Mark sold'}</Text>
                  </Pressable>
                  <Pressable style={s.trashBtn} onPress={() => remove(item)} accessibilityLabel="Remove listing">
                    <Text style={s.trashText}>🗑</Text>
                  </Pressable>
                </>
              ) : !item.sold ? (
                <>
                  <Pressable
                    style={styles.primaryButton}
                    onPress={() => contact(`tel:+91${digits(item.phone)}`, 'Could not start a call.')}
                  >
                    <Text style={styles.primaryButtonText}>📞 Call</Text>
                  </Pressable>
                  <Pressable
                    style={styles.secondaryButton}
                    onPress={() =>
                      contact(
                        `https://wa.me/91${digits(item.phone)}?text=${encodeURIComponent(`Hi, I saw your ${item.name} on FarmAssist. Is it still available?`)}`,
                        'Could not open WhatsApp.',
                      )
                    }
                  >
                    <Text style={styles.secondaryButtonText}>💬 WhatsApp</Text>
                  </Pressable>
                </>
              ) : (
                <Text style={styles.mutedText}>This item has been sold</Text>
              )}
            </View>
          </View>
        ))
      )}

      <Modal visible={showModal} animationType="slide" onRequestClose={() => setShowModal(false)}>
        <ScrollView style={styles.page} contentContainerStyle={styles.scrollContent}>
          <PageHeader title="Sell equipment" subtitle="List it for farmers nearby" backTo={false} onBack={() => setShowModal(false)} />

          <Text style={styles.label}>Equipment name *</Text>
          <TextInput
            style={styles.input}
            placeholder="e.g. Mahindra 575 DI Tractor"
            value={form.name}
            onChangeText={(v) => setField('name', v)}
            autoFocus
          />

          <Text style={[styles.label, s.fieldGap]}>Category</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipRow}>
            {CATEGORIES.filter((c) => c.id !== 'all').map((c) => (
              <Pressable key={c.id} style={[s.chip, form.category === c.id && s.chipActive]} onPress={() => setField('category', c.id)}>
                <Text style={[s.chipText, form.category === c.id && s.chipTextActive]}>{c.icon} {c.name}</Text>
              </Pressable>
            ))}
          </ScrollView>

          <Text style={[styles.label, s.fieldGap]}>Condition</Text>
          <View style={s.chipRowWrap}>
            {(['Excellent', 'Good', 'Fair'] as const).map((q) => (
              <Pressable key={q} style={[s.chip, form.quality === q && s.chipActive]} onPress={() => setField('quality', q)}>
                <Text style={[s.chipText, form.quality === q && s.chipTextActive]}>{q}</Text>
              </Pressable>
            ))}
          </View>

          <Text style={[styles.label, s.fieldGap]}>Price (₹) *</Text>
          <TextInput
            style={styles.input}
            placeholder="e.g. 450000"
            value={form.price}
            onChangeText={(v) => setField('price', v)}
            keyboardType="numeric"
          />
          {Number(form.price.replace(/[^\d.]/g, '')) > 0 ? (
            <Text style={[styles.mutedText, s.hint]}>Shown as {formatINR(form.price)}</Text>
          ) : null}

          <Text style={[styles.label, s.fieldGap]}>Description</Text>
          <TextInput
            style={[styles.input, s.textarea]}
            placeholder="Model year, hours used, condition, accessories…"
            value={form.desc}
            onChangeText={(v) => setField('desc', v)}
            multiline
            numberOfLines={3}
            textAlignVertical="top"
          />

          <Text style={[styles.label, s.fieldGap]}>Contact number *</Text>
          <TextInput
            style={styles.input}
            value={form.phone}
            onChangeText={(v) => setField('phone', v)}
            keyboardType="phone-pad"
          />

          <Text style={[styles.label, s.fieldGap]}>Location *</Text>
          <TextInput style={styles.input} value={form.location} onChangeText={(v) => setField('location', v)} />

          <Pressable
            style={[styles.primaryButton, saving && styles.primaryButtonDisabled]}
            onPress={submit}
            disabled={saving}
          >
            <Text style={styles.primaryButtonText}>{saving ? 'Posting…' : 'Post listing'}</Text>
          </Pressable>
          <Pressable style={styles.secondaryButton} onPress={() => setShowModal(false)}>
            <Text style={styles.secondaryButtonText}>Cancel</Text>
          </Pressable>
        </ScrollView>
      </Modal>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  sellBtn: { backgroundColor: '#fff', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8 },
  sellBtnText: { color: colors.greenDeep, fontSize: 14, fontWeight: '800' },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    marginBottom: 12,
  },
  searchIcon: { fontSize: 16, marginRight: 8 },
  searchInput: { flex: 1, fontSize: 16, color: colors.ink, paddingVertical: 12 },
  sortRow: { marginBottom: 8 },
  catRow: { marginBottom: 12 },
  chipRow: { gap: 8, paddingRight: 4 },
  chipRowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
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
  tabs: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  tab: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
    backgroundColor: colors.surface,
  },
  tabActive: { backgroundColor: colors.greenMid, borderColor: colors.greenMid },
  tabText: { fontSize: 13, fontWeight: '700', color: colors.ink, textAlign: 'center' },
  tabTextActive: { color: '#fff' },
  cardSold: { opacity: 0.75 },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  itemIcon: { fontSize: 40 },
  badges: { flexDirection: 'row', gap: 6, flexShrink: 1, flexWrap: 'wrap', justifyContent: 'flex-end' },
  badge: { fontSize: 11, fontWeight: '700', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, overflow: 'hidden' },
  badgeMine: { backgroundColor: colors.purpleBg, color: colors.purple },
  badgeSold: { backgroundColor: colors.errorBg, color: colors.error },
  itemName: { fontSize: 16, fontWeight: '700', color: colors.ink, marginTop: 8 },
  itemPrice: { fontSize: 20, fontWeight: '800', color: colors.greenDeep, marginTop: 4 },
  itemDesc: { fontSize: 14, color: colors.inkSecondary, lineHeight: 20, marginTop: 6 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 12, alignItems: 'center' },
  trashBtn: { borderWidth: 1, borderColor: colors.error, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 12, marginTop: 8 },
  trashText: { fontSize: 16 },
  fieldGap: { marginTop: 16 },
  hint: { marginTop: 4 },
  textarea: { minHeight: 84, paddingTop: 12 },
});
