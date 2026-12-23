import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import API, { apiError } from '../../services/api';
import { colorFor, initials, timeAgo } from '../../utils/format';
import { colors } from '../../theme/colors';
import { styles } from '../../theme/styles';
import PageHeader from '../../components/PageHeader';
import Loading from '../../components/Loading';
import ErrorCard from '../../components/ErrorCard';
import EmptyState from '../../components/EmptyState';

interface Author {
  id: string | null;
  name: string;
  location: string;
}

interface Reply {
  _id: string;
  content: string;
  createdAt: string;
  author: Author;
  isMine: boolean;
  likes: number;
  likedByMe: boolean;
}

interface Question {
  _id: string;
  title: string;
  content: string;
  category: string;
  solved: boolean;
  createdAt: string;
  author: Author;
  isMine: boolean;
  likes: number;
  likedByMe: boolean;
  replies: Reply[];
}

const CATEGORIES = ['General', 'Crop Health', 'Soil & Fertilizer', 'Irrigation', 'Weather', 'Market', 'Equipment', 'Schemes'];
const FILTERS = ['All', 'Unanswered', 'Solved', 'Mine'] as const;
type Filter = (typeof FILTERS)[number];

function Avatar({ author, small }: { author: Author; small?: boolean }) {
  return (
    <View style={[s.avatar, small && s.avatarSm, { backgroundColor: colorFor(author.id || author.name) }]}>
      <Text style={[s.avatarText, small && s.avatarTextSm]}>{initials(author.name)}</Text>
    </View>
  );
}

export default function Community() {
  const [questions, setQuestions] = useState<Question[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [filter, setFilter] = useState<Filter>('All');
  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showAsk, setShowAsk] = useState(false);
  const [draft, setDraft] = useState({ title: '', content: '', category: 'General' });
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const showNotice = (text: string, type: 'success' | 'error' = 'success') => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 2500);
  };

  const load = useCallback(async () => {
    try {
      setLoadError('');
      const res = await API.get<Question[]>('/community/questions');
      setQuestions(res.data);
    } catch (err) {
      setLoadError(apiError(err, 'Could not load questions'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  // Refresh the list every time the user returns to this tab (website: useIonViewWillEnter).
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const replace = (q: Question) => setQuestions((prev) => prev.map((x) => (x._id === q._id ? q : x)));

  const selected = questions.find((q) => q._id === selectedId) || null;

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return questions.filter((q) => {
      if (filter === 'Unanswered' && q.replies.length > 0) return false;
      if (filter === 'Solved' && !q.solved) return false;
      if (filter === 'Mine' && !q.isMine) return false;
      if (category && q.category !== category) return false;
      if (term && !`${q.title} ${q.content} ${q.author.name}`.toLowerCase().includes(term)) return false;
      return true;
    });
  }, [questions, filter, category, search]);

  const counts = useMemo(
    () => ({
      All: questions.length,
      Unanswered: questions.filter((q) => q.replies.length === 0).length,
      Solved: questions.filter((q) => q.solved).length,
      Mine: questions.filter((q) => q.isMine).length,
    }),
    [questions],
  );

  const submitQuestion = async () => {
    if (draft.title.trim().length < 8) return showNotice('Title should be at least 8 characters', 'error');
    if (draft.content.trim().length < 10) return showNotice('Please add a little more detail', 'error');
    try {
      setBusy(true);
      const res = await API.post<{ question: Question }>('/community/questions', draft);
      setQuestions((prev) => [res.data.question, ...prev]);
      setDraft({ title: '', content: '', category: 'General' });
      setShowAsk(false);
      setSelectedId(res.data.question._id);
      showNotice('Question posted');
    } catch (err) {
      showNotice(apiError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const submitReply = async () => {
    if (!selected || reply.trim().length < 2) return;
    try {
      setBusy(true);
      const res = await API.post<{ question: Question }>(`/community/questions/${selected._id}/reply`, { content: reply });
      replace(res.data.question);
      setReply('');
    } catch (err) {
      showNotice(apiError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const likeQuestion = async (q: Question) => {
    // Optimistic update, reverted on failure (same as the website).
    replace({ ...q, likedByMe: !q.likedByMe, likes: q.likes + (q.likedByMe ? -1 : 1) });
    try {
      const res = await API.post<{ question: Question }>(`/community/questions/${q._id}/like`);
      replace(res.data.question);
    } catch (err) {
      replace(q);
      showNotice(apiError(err), 'error');
    }
  };

  const likeReply = async (q: Question, r: Reply) => {
    try {
      const res = await API.post<{ question: Question }>(`/community/questions/${q._id}/replies/${r._id}/like`);
      replace(res.data.question);
    } catch (err) {
      showNotice(apiError(err), 'error');
    }
  };

  const toggleSolved = async (q: Question) => {
    try {
      const res = await API.patch<{ question: Question }>(`/community/questions/${q._id}/solved`);
      replace(res.data.question);
      showNotice(res.data.question.solved ? 'Marked as solved ✓' : 'Marked as open');
    } catch (err) {
      showNotice(apiError(err), 'error');
    }
  };

  const deleteQuestion = (q: Question) =>
    Alert.alert('Delete question?', 'All replies will be deleted too.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await API.delete(`/community/questions/${q._id}`);
            setQuestions((prev) => prev.filter((x) => x._id !== q._id));
            setSelectedId(null);
            showNotice('Question deleted');
          } catch (err) {
            showNotice(apiError(err), 'error');
          }
        },
      },
    ]);

  const noticeBanner = notice ? (
    <View style={notice.type === 'error' ? styles.errorBox : styles.successBox}>
      <Text style={notice.type === 'error' ? styles.errorText : styles.successText}>{notice.text}</Text>
    </View>
  ) : null;

  const authorLine = (a: Author, isMine: boolean, date: string) => (
    <View style={s.authorLine}>
      <Text style={s.authorName}>{isMine ? 'You' : a.name}</Text>
      <Text style={styles.mutedText}>
        {a.location ? `${a.location} · ` : ''}
        {timeAgo(date)}
      </Text>
    </View>
  );

  // ── Detail view ──
  if (selected) {
    return (
      <View style={styles.page}>
        <PageHeader title="Question" subtitle={selected.category} onBack={() => setSelectedId(null)} />
        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          {noticeBanner}
          <View style={styles.card}>
            <View style={s.qHead}>
              <Avatar author={selected.author} />
              {authorLine(selected.author, selected.isMine, selected.createdAt)}
              {selected.solved ? <Text style={[s.badge, s.badgeGreen]}>✓ Solved</Text> : null}
            </View>
            <Text style={s.detailTitle}>{selected.title}</Text>
            <Text style={s.detailText}>{selected.content}</Text>
            <View style={s.qFoot}>
              <Pressable onPress={() => likeQuestion(selected)} style={s.action}>
                <Text style={[s.actionText, selected.likedByMe && s.liked]}>
                  {selected.likedByMe ? '💚' : '🤍'} {selected.likes} helpful
                </Text>
              </Pressable>
              {selected.isMine ? (
                <>
                  <Pressable onPress={() => toggleSolved(selected)} style={s.action}>
                    <Text style={s.actionText}>{selected.solved ? '↺ Reopen' : '✓ Mark solved'}</Text>
                  </Pressable>
                  <Pressable onPress={() => deleteQuestion(selected)} style={s.action}>
                    <Text style={[s.actionText, s.dangerText]}>🗑 Delete</Text>
                  </Pressable>
                </>
              ) : null}
            </View>
          </View>

          <Text style={s.secLabel}>
            {selected.replies.length} {selected.replies.length === 1 ? 'Answer' : 'Answers'}
          </Text>

          {selected.replies.length === 0 ? (
            <EmptyState icon="💬" text="No answers yet. Share what has worked on your farm." />
          ) : (
            selected.replies.map((r) => (
              <View key={r._id} style={[styles.card, s.replyCard, r.isMine && s.replyMine]}>
                <View style={s.qHead}>
                  <Avatar author={r.author} small />
                  {authorLine(r.author, r.isMine, r.createdAt)}
                </View>
                <Text style={s.detailText}>{r.content}</Text>
                <Pressable onPress={() => likeReply(selected, r)} style={s.action}>
                  <Text style={[s.actionText, r.likedByMe && s.liked]}>
                    {r.likedByMe ? '💚' : '🤍'} {r.likes}
                  </Text>
                </Pressable>
              </View>
            ))
          )}

          <View style={styles.card}>
            <TextInput
              style={[styles.input, s.composer]}
              placeholder="Write your answer…"
              value={reply}
              onChangeText={setReply}
              multiline
              numberOfLines={3}
              maxLength={4000}
            />
            <Text style={styles.mutedText}>Be specific — mention crop, dose and timing where possible.</Text>
            <Pressable
              onPress={submitReply}
              disabled={busy || reply.trim().length < 2}
              style={[styles.primaryButton, (busy || reply.trim().length < 2) && styles.primaryButtonDisabled]}
            >
              <Text style={styles.primaryButtonText}>{busy ? 'Posting…' : 'Post answer'}</Text>
            </Pressable>
          </View>
        </ScrollView>
      </View>
    );
  }

  // ── List view ──
  return (
    <View style={styles.page}>
      <PageHeader
        title="Community"
        subtitle={`${questions.length} discussion${questions.length === 1 ? '' : 's'} from farmers`}
        backTo={false}
        actions={(
          <Pressable onPress={() => setShowAsk(true)} style={s.askBtn}>
            <Text style={s.askBtnText}>+ Ask</Text>
          </Pressable>
        )}
      />
      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        {noticeBanner}
        <View style={s.searchRow}>
          <Text style={s.searchIcon}>🔍</Text>
          <TextInput
            style={s.searchInput}
            placeholder="Search questions, crops, problems…"
            value={search}
            onChangeText={setSearch}
            returnKeyType="search"
          />
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.chipRow}>
          {FILTERS.map((f) => (
            <Pressable key={f} onPress={() => setFilter(f)} style={[s.chip, filter === f && s.chipActive]}>
              <Text style={[s.chipText, filter === f && s.chipTextActive]}>
                {f === 'Mine' ? 'My questions' : f} ({counts[f]})
              </Text>
            </Pressable>
          ))}
        </ScrollView>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.chipRow}>
          <Pressable onPress={() => setCategory('')} style={[s.chip, category === '' && s.chipActive]}>
            <Text style={[s.chipText, category === '' && s.chipTextActive]}>All topics</Text>
          </Pressable>
          {CATEGORIES.map((c) => (
            <Pressable key={c} onPress={() => setCategory(c)} style={[s.chip, category === c && s.chipActive]}>
              <Text style={[s.chipText, category === c && s.chipTextActive]}>{c}</Text>
            </Pressable>
          ))}
        </ScrollView>

        <Pressable onPress={() => setShowAsk(true)} style={[styles.card, s.askCard]}>
          <Text style={s.askIcon}>💬</Text>
          <View style={s.askBody}>
            <Text style={s.askTitle}>Have a farming problem?</Text>
            <Text style={styles.mutedText}>Ask farmers and experts in your area</Text>
          </View>
          <Text style={styles.linkText}>Ask now →</Text>
        </Pressable>

        {loading ? (
          <Loading text="Loading questions…" />
        ) : loadError ? (
          <ErrorCard message={loadError} onRetry={load} />
        ) : filtered.length === 0 ? (
          <View>
            <EmptyState
              icon="🌾"
              text={questions.length ? 'No questions match. Try a different filter or search term.' : 'Ask about pests, fertilizer, irrigation or prices and other farmers will help.'}
            />
            <Pressable onPress={() => setShowAsk(true)} style={styles.primaryButton}>
              <Text style={styles.primaryButtonText}>{questions.length ? 'Ask a question' : 'Be the first to ask'}</Text>
            </Pressable>
          </View>
        ) : (
          filtered.map((q) => (
            <Pressable key={q._id} onPress={() => setSelectedId(q._id)} style={styles.card}>
              <View style={s.qHead}>
                <Avatar author={q.author} />
                {authorLine(q.author, q.isMine, q.createdAt)}
                {q.solved ? (
                  <Text style={[s.badge, s.badgeGreen]}>✓ Solved</Text>
                ) : q.replies.length === 0 ? (
                  <Text style={[s.badge, s.badgeAmber]}>Unanswered</Text>
                ) : null}
              </View>
              <Text style={[s.badge, s.badgeBlue]}>{q.category}</Text>
              <Text style={s.qTitle}>{q.title}</Text>
              <Text style={s.qText} numberOfLines={3}>{q.content}</Text>
              <View style={s.qFoot}>
                <Pressable onPress={() => likeQuestion(q)} style={s.action}>
                  <Text style={[s.actionText, q.likedByMe && s.liked]}>
                    {q.likedByMe ? '💚' : '🤍'} {q.likes}
                  </Text>
                </Pressable>
                <Text style={s.actionText}>💬 {q.replies.length} {q.replies.length === 1 ? 'answer' : 'answers'}</Text>
                <Text style={[s.actionText, styles.linkText]}>View →</Text>
              </View>
            </Pressable>
          ))
        )}
      </ScrollView>

      {/* Ask form — hand-rolled Modal, like the website's hand-rolled div modal. */}
      <Modal visible={showAsk} animationType="slide" onRequestClose={() => setShowAsk(false)}>
        <ScrollView style={s.modal} contentContainerStyle={s.modalContent} keyboardShouldPersistTaps="handled">
          <View style={s.modalHead}>
            <Text style={s.modalTitle}>Ask the community</Text>
            <Pressable onPress={() => setShowAsk(false)} accessibilityLabel="Close">
              <Text style={s.modalClose}>✕</Text>
            </Pressable>
          </View>
          <Text style={styles.label}>Topic</Text>
          <View style={s.catWrap}>
            {CATEGORIES.map((c) => (
              <Pressable key={c} onPress={() => setDraft({ ...draft, category: c })} style={[s.chip, draft.category === c && s.chipActive]}>
                <Text style={[s.chipText, draft.category === c && s.chipTextActive]}>{c}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.label}>Question *</Text>
          <TextInput
            style={styles.input}
            placeholder="e.g. Why are my wheat leaves turning yellow?"
            value={draft.title}
            maxLength={160}
            onChangeText={(v) => setDraft({ ...draft, title: v })}
            autoFocus
          />
          <Text style={[styles.label, s.fieldGap]}>Details *</Text>
          <TextInput
            style={[styles.input, s.textarea]}
            placeholder="Crop, stage, what you've noticed, what you've already tried…"
            value={draft.content}
            maxLength={4000}
            onChangeText={(v) => setDraft({ ...draft, content: v })}
            multiline
            numberOfLines={5}
            textAlignVertical="top"
          />
          <Text style={[styles.mutedText, s.charCount]}>{draft.title.trim().length}/160 · {draft.content.trim().length}/4000</Text>
          <View style={s.modalFoot}>
            <Pressable onPress={() => setShowAsk(false)} style={[styles.secondaryButton, s.footBtn]}>
              <Text style={styles.secondaryButtonText}>Cancel</Text>
            </Pressable>
            <Pressable onPress={submitQuestion} disabled={busy} style={[styles.primaryButton, s.footBtn, busy && styles.primaryButtonDisabled]}>
              <Text style={styles.primaryButtonText}>{busy ? 'Posting…' : 'Post question'}</Text>
            </Pressable>
          </View>
        </ScrollView>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  avatarSm: { width: 32, height: 32, borderRadius: 16 },
  avatarText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  avatarTextSm: { fontSize: 12 },
  authorLine: { flex: 1 },
  authorName: { fontSize: 14, fontWeight: '700', color: colors.ink },
  qHead: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  qFoot: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 12, flexWrap: 'wrap' },
  action: { paddingVertical: 4 },
  actionText: { fontSize: 14, color: colors.inkSecondary, fontWeight: '600' },
  liked: { color: colors.greenMid },
  dangerText: { color: colors.error },
  badge: { fontSize: 12, fontWeight: '700', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, overflow: 'hidden', alignSelf: 'flex-start' },
  badgeGreen: { backgroundColor: colors.greenPale, color: colors.greenDeep },
  badgeAmber: { backgroundColor: colors.amberBg, color: colors.amber },
  badgeBlue: { backgroundColor: colors.blueBg, color: colors.blue, marginBottom: 8 },
  qTitle: { fontSize: 16, fontWeight: '700', color: colors.ink, lineHeight: 21 },
  qText: { fontSize: 14, color: colors.inkSecondary, lineHeight: 20, marginTop: 4 },
  detailTitle: { fontSize: 19, fontWeight: '800', color: colors.ink, lineHeight: 25 },
  detailText: { fontSize: 15, color: colors.inkSecondary, lineHeight: 22, marginTop: 8 },
  secLabel: { fontSize: 15, fontWeight: '700', color: colors.ink, marginVertical: 4 },
  replyCard: { marginBottom: 10 },
  replyMine: { borderColor: colors.greenMid },
  composer: { minHeight: 80, textAlignVertical: 'top', marginBottom: 8 },
  askBtn: { backgroundColor: 'rgba(255,255,255,0.16)', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8 },
  askBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  searchRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: 12, marginBottom: 12 },
  searchIcon: { fontSize: 16, marginRight: 8 },
  searchInput: { flex: 1, paddingVertical: 12, fontSize: 16, color: colors.ink },
  chipRow: { marginBottom: 10 },
  chip: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 7, marginRight: 8 },
  chipActive: { backgroundColor: colors.greenMid, borderColor: colors.greenMid },
  chipText: { fontSize: 13, fontWeight: '600', color: colors.inkSecondary },
  chipTextActive: { color: '#fff' },
  askCard: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  askIcon: { fontSize: 28 },
  askBody: { flex: 1 },
  askTitle: { fontSize: 15, fontWeight: '700', color: colors.ink },
  modal: { flex: 1, backgroundColor: colors.greenBg },
  modalContent: { padding: 16, paddingTop: 48, paddingBottom: 32 },
  modalHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 },
  modalTitle: { fontSize: 20, fontWeight: '800', color: colors.ink },
  modalClose: { fontSize: 20, color: colors.muted, padding: 4 },
  catWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  fieldGap: { marginTop: 14 },
  textarea: { minHeight: 120, textAlignVertical: 'top' },
  charCount: { marginTop: 6 },
  modalFoot: { flexDirection: 'row', gap: 10, marginTop: 16 },
  footBtn: { flex: 1, marginTop: 0 },
});
