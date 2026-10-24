import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useIonAlert, useIonToast } from '@ionic/react';
import Footer from '../../components/Footer';
import PageHeader from '../../components/PageHeader';
import API, { apiError } from '../../services/api';
import { colorFor, initials, timeAgo } from '../../utils/format';
import './community.css';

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

const Avatar: React.FC<{ author: Author; size?: 'sm' }> = ({ author, size }) => (
  <div className={`fa-avatar ${size || ''}`} style={{ background: colorFor(author.id || author.name) }}>
    {initials(author.name)}
  </div>
);

const CommunityExpertsScreen: React.FC = () => {
  const [presentToast] = useIonToast();
  const [presentAlert] = useIonAlert();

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

  const toast = (message: string, color: 'success' | 'danger' = 'success') =>
    presentToast({ message, duration: 2200, color, position: 'top' });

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

  useEffect(() => {
    load();
  }, [load]);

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
    [questions]
  );

  const submitQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (draft.title.trim().length < 8) return toast('Title should be at least 8 characters', 'danger');
    if (draft.content.trim().length < 10) return toast('Please add a little more detail', 'danger');
    try {
      setBusy(true);
      const res = await API.post<{ question: Question }>('/community/questions', draft);
      setQuestions((prev) => [res.data.question, ...prev]);
      setDraft({ title: '', content: '', category: 'General' });
      setShowAsk(false);
      setSelectedId(res.data.question._id);
      toast('Question posted');
    } catch (err) {
      toast(apiError(err), 'danger');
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
      toast(apiError(err), 'danger');
    } finally {
      setBusy(false);
    }
  };

  const likeQuestion = async (q: Question, e?: React.MouseEvent) => {
    e?.stopPropagation();
    // optimistic update
    replace({ ...q, likedByMe: !q.likedByMe, likes: q.likes + (q.likedByMe ? -1 : 1) });
    try {
      const res = await API.post<{ question: Question }>(`/community/questions/${q._id}/like`);
      replace(res.data.question);
    } catch (err) {
      replace(q);
      toast(apiError(err), 'danger');
    }
  };

  const likeReply = async (q: Question, r: Reply) => {
    try {
      const res = await API.post<{ question: Question }>(`/community/questions/${q._id}/replies/${r._id}/like`);
      replace(res.data.question);
    } catch (err) {
      toast(apiError(err), 'danger');
    }
  };

  const toggleSolved = async (q: Question) => {
    try {
      const res = await API.patch<{ question: Question }>(`/community/questions/${q._id}/solved`);
      replace(res.data.question);
      toast(res.data.question.solved ? 'Marked as solved ✓' : 'Marked as open');
    } catch (err) {
      toast(apiError(err), 'danger');
    }
  };

  const deleteQuestion = (q: Question) =>
    presentAlert({
      header: 'Delete question?',
      message: 'All replies will be deleted too.',
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        {
          text: 'Delete',
          role: 'destructive',
          handler: async () => {
            try {
              await API.delete(`/community/questions/${q._id}`);
              setQuestions((prev) => prev.filter((x) => x._id !== q._id));
              setSelectedId(null);
              toast('Question deleted');
            } catch (err) {
              toast(apiError(err), 'danger');
            }
          },
        },
      ],
    });

  const authorLine = (a: Author, isMine: boolean, date: string) => (
    <div className="cm-author">
      <span className="cm-author-name">{isMine ? 'You' : a.name}</span>
      <span className="cm-author-meta">
        {a.location ? `${a.location} · ` : ''}
        {timeAgo(date)}
      </span>
    </div>
  );

  // ── Detail view ──
  if (selected) {
    return (
      <div className="fa-page cm-page">
        <PageHeader title="Question" subtitle={selected.category} onBack={() => setSelectedId(null)} />
        <div className="fa-container fa-container-narrow">
          <article className="fa-card cm-detail">
            <div className="cm-q-head">
              <Avatar author={selected.author} />
              {authorLine(selected.author, selected.isMine, selected.createdAt)}
              {selected.solved && <span className="fa-badge green">✓ Solved</span>}
            </div>
            <h2 className="cm-detail-title">{selected.title}</h2>
            <p className="cm-detail-text">{selected.content}</p>
            <div className="cm-q-foot">
              <button type="button" className={`cm-action ${selected.likedByMe ? 'liked' : ''}`} onClick={() => likeQuestion(selected)}>
                {selected.likedByMe ? '💚' : '🤍'} {selected.likes} helpful
              </button>
              {selected.isMine && (
                <>
                  <button type="button" className="cm-action" onClick={() => toggleSolved(selected)}>
                    {selected.solved ? '↺ Reopen' : '✓ Mark solved'}
                  </button>
                  <button type="button" className="cm-action danger" onClick={() => deleteQuestion(selected)}>
                    🗑 Delete
                  </button>
                </>
              )}
            </div>
          </article>

          <div className="fa-section-title">
            {selected.replies.length} {selected.replies.length === 1 ? 'Answer' : 'Answers'}
          </div>

          {selected.replies.length === 0 && (
            <div className="fa-empty cm-no-replies">
              <div className="fa-empty-text">No answers yet. Share what has worked on your farm.</div>
            </div>
          )}

          <div className="cm-replies">
            {selected.replies.map((r) => (
              <div key={r._id} className={`cm-reply ${r.isMine ? 'mine' : ''}`}>
                <Avatar author={r.author} size="sm" />
                <div className="cm-reply-body">
                  {authorLine(r.author, r.isMine, r.createdAt)}
                  <p className="cm-reply-text">{r.content}</p>
                  <button type="button" className={`cm-action sm ${r.likedByMe ? 'liked' : ''}`} onClick={() => likeReply(selected, r)}>
                    {r.likedByMe ? '💚' : '🤍'} {r.likes}
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="fa-card cm-composer">
            <textarea
              className="fa-textarea"
              placeholder="Write your answer…"
              value={reply}
              onChange={(e) => setReply(e.target.value)}
              rows={3}
              maxLength={4000}
            />
            <div className="cm-composer-foot">
              <span className="fa-hint">Be specific — mention crop, dose and timing where possible.</span>
              <button type="button" className="fa-btn fa-btn-primary" onClick={submitReply} disabled={busy || reply.trim().length < 2}>
                {busy && <span className="fa-spinner" />} Post answer
              </button>
            </div>
          </div>
        </div>
        <Footer />
      </div>
    );
  }

  // ── List view ──
  return (
    <div className="fa-page cm-page">
      <PageHeader
        title="Community"
        subtitle={`${questions.length} discussion${questions.length === 1 ? '' : 's'} from farmers`}
        actions={
          <button type="button" className="fa-btn fa-btn-sm" onClick={() => setShowAsk(true)}>
            + Ask
          </button>
        }
      />

      <div className="fa-container fa-container-narrow">
        <div className="cm-search">
          <span>🔍</span>
          <input
            type="search"
            placeholder="Search questions, crops, problems…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="fa-tabs cm-filters">
          {FILTERS.map((f) => (
            <button key={f} type="button" className={`fa-tab ${filter === f ? 'active' : ''}`} onClick={() => setFilter(f)}>
              {f === 'Mine' ? 'My questions' : f} ({counts[f]})
            </button>
          ))}
        </div>

        <div className="fa-chips cm-cats">
          <button type="button" className={`fa-chip ${category === '' ? 'active' : ''}`} onClick={() => setCategory('')}>
            All topics
          </button>
          {CATEGORIES.map((c) => (
            <button key={c} type="button" className={`fa-chip ${category === c ? 'active' : ''}`} onClick={() => setCategory(c)}>
              {c}
            </button>
          ))}
        </div>

        <button type="button" className="cm-ask-card" onClick={() => setShowAsk(true)}>
          <span className="cm-ask-icon">💬</span>
          <span>
            <strong>Have a farming problem?</strong>
            <span className="cm-ask-sub">Ask farmers and experts in your area</span>
          </span>
          <span className="cm-ask-cta">Ask now →</span>
        </button>

        {loading ? (
          [0, 1, 2].map((i) => <div key={i} className="fa-skeleton" style={{ height: 150, marginBottom: 12 }} />)
        ) : loadError ? (
          <div className="fa-alert error">
            {loadError}
            <button type="button" className="fa-btn fa-btn-sm fa-btn-outline" onClick={load} style={{ marginLeft: 'auto' }}>
              Retry
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="fa-empty">
            <div className="fa-empty-icon">🌾</div>
            <div className="fa-empty-title">{questions.length ? 'No questions match' : 'Be the first to ask'}</div>
            <div className="fa-empty-text">
              {questions.length
                ? 'Try a different filter or search term.'
                : 'Ask about pests, fertilizer, irrigation or prices and other farmers will help.'}
            </div>
            <button type="button" className="fa-btn fa-btn-primary" onClick={() => setShowAsk(true)}>
              Ask a question
            </button>
          </div>
        ) : (
          <div className="cm-list">
            {filtered.map((q) => (
              <article key={q._id} className="fa-card fa-card-hover cm-q" onClick={() => setSelectedId(q._id)}>
                <div className="cm-q-head">
                  <Avatar author={q.author} />
                  {authorLine(q.author, q.isMine, q.createdAt)}
                  {q.solved ? (
                    <span className="fa-badge green">✓ Solved</span>
                  ) : q.replies.length === 0 ? (
                    <span className="fa-badge amber">Unanswered</span>
                  ) : null}
                </div>
                <span className="fa-badge blue cm-cat">{q.category}</span>
                <h3 className="cm-q-title">{q.title}</h3>
                <p className="cm-q-text">{q.content}</p>
                <div className="cm-q-foot">
                  <button type="button" className={`cm-action ${q.likedByMe ? 'liked' : ''}`} onClick={(e) => likeQuestion(q, e)}>
                    {q.likedByMe ? '💚' : '🤍'} {q.likes}
                  </button>
                  <span className="cm-action static">💬 {q.replies.length} {q.replies.length === 1 ? 'answer' : 'answers'}</span>
                  <span className="cm-open">View →</span>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {showAsk && (
        <div className="fa-modal-overlay" onClick={() => setShowAsk(false)}>
          <form className="fa-modal" onClick={(e) => e.stopPropagation()} onSubmit={submitQuestion}>
            <div className="fa-modal-head">
              <span className="fa-modal-title">Ask the community</span>
              <button type="button" className="fa-icon-btn" onClick={() => setShowAsk(false)} aria-label="Close">
                ✕
              </button>
            </div>
            <div className="fa-modal-body">
              <div className="fa-field">
                <label className="fa-label">Topic</label>
                <div className="fa-chips wrap">
                  {CATEGORIES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      className={`fa-chip ${draft.category === c ? 'active' : ''}`}
                      onClick={() => setDraft({ ...draft, category: c })}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>
              <div className="fa-field">
                <label className="fa-label">
                  Question<span className="req">*</span>
                </label>
                <input
                  className="fa-input"
                  placeholder="e.g. Why are my wheat leaves turning yellow?"
                  value={draft.title}
                  maxLength={160}
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                  autoFocus
                />
              </div>
              <div className="fa-field">
                <label className="fa-label">
                  Details<span className="req">*</span>
                </label>
                <textarea
                  className="fa-textarea"
                  rows={5}
                  placeholder="Crop, stage, what you've noticed, what you've already tried…"
                  value={draft.content}
                  maxLength={4000}
                  onChange={(e) => setDraft({ ...draft, content: e.target.value })}
                />
              </div>
            </div>
            <div className="fa-modal-foot">
              <button type="button" className="fa-btn fa-btn-outline" onClick={() => setShowAsk(false)}>
                Cancel
              </button>
              <button type="submit" className="fa-btn fa-btn-primary" disabled={busy}>
                {busy && <span className="fa-spinner" />} Post question
              </button>
            </div>
          </form>
        </div>
      )}

      <Footer />
    </div>
  );
};

export default CommunityExpertsScreen;
