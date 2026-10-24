const Question = require("../models/Question");
const Profile = require("../models/Profile");

const MAX_TITLE = 160;
const MAX_CONTENT = 4000;

// Shapes a question for the client: author location from their profile,
// whether the current viewer liked it / owns it.
async function serialize(questions, viewerId) {
  const list = Array.isArray(questions) ? questions : [questions];
  const userIds = new Set();
  for (const q of list) {
    if (q.user?._id) userIds.add(String(q.user._id));
    for (const r of q.replies || []) if (r.user?._id) userIds.add(String(r.user._id));
  }
  const profiles = await Profile.find({ user: { $in: [...userIds] } }).select("user district state");
  const locationOf = new Map(
    profiles.map((p) => [String(p.user), [p.district, p.state].filter(Boolean).join(", ")])
  );

  const viewer = viewerId ? String(viewerId) : null;
  const author = (u) => ({
    id: u?._id ? String(u._id) : null,
    name: u?.name || "Farmer",
    location: (u?._id && locationOf.get(String(u._id))) || "",
  });

  const out = list.map((q) => ({
    _id: q._id,
    title: q.title,
    content: q.content,
    category: q.category || "General",
    solved: q.solved,
    createdAt: q.createdAt,
    author: author(q.user),
    isMine: Boolean(viewer && q.user?._id && String(q.user._id) === viewer),
    likes: q.likedBy?.length ?? q.likes ?? 0,
    likedByMe: Boolean(viewer && (q.likedBy || []).some((id) => String(id) === viewer)),
    replies: (q.replies || []).map((r) => ({
      _id: r._id,
      content: r.content,
      createdAt: r.createdAt,
      author: author(r.user),
      isMine: Boolean(viewer && r.user?._id && String(r.user._id) === viewer),
      likes: r.likedBy?.length ?? r.likes ?? 0,
      likedByMe: Boolean(viewer && (r.likedBy || []).some((id) => String(id) === viewer)),
    })),
  }));
  return Array.isArray(questions) ? out : out[0];
}

const loadQuestion = (id) =>
  Question.findById(id).populate("user", "name").populate("replies.user", "name");

// GET /api/community/questions
exports.getQuestions = async (req, res) => {
  try {
    const questions = await Question.find()
      .populate("user", "name")
      .populate("replies.user", "name")
      .sort({ createdAt: -1 })
      .limit(200);

    res.json(await serialize(questions, req.user?.id));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// POST /api/community/questions
exports.addQuestion = async (req, res) => {
  try {
    const title = String(req.body.title || "").trim();
    const content = String(req.body.content || "").trim();
    const category = String(req.body.category || "General").trim().slice(0, 40);

    if (title.length < 8) {
      return res.status(400).json({ message: "Title should be at least 8 characters" });
    }
    if (content.length < 10) {
      return res.status(400).json({ message: "Please describe your question in a little more detail" });
    }

    const question = await Question.create({
      user: req.user.id,
      title: title.slice(0, MAX_TITLE),
      content: content.slice(0, MAX_CONTENT),
      category,
    });

    res.status(201).json({ message: "Question posted", question: await serialize(await loadQuestion(question._id), req.user.id) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// POST /api/community/questions/:id/reply
exports.addReply = async (req, res) => {
  try {
    const content = String(req.body.content || "").trim();
    if (content.length < 2) {
      return res.status(400).json({ message: "Reply cannot be empty" });
    }

    const question = await Question.findById(req.params.id);
    if (!question) {
      return res.status(404).json({ message: "Question not found" });
    }

    question.replies.push({ user: req.user.id, content: content.slice(0, MAX_CONTENT) });
    await question.save();

    res.json({ message: "Reply added", question: await serialize(await loadQuestion(question._id), req.user.id) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

function toggle(list, userId) {
  const idx = list.findIndex((id) => String(id) === String(userId));
  if (idx >= 0) list.splice(idx, 1);
  else list.push(userId);
}

// POST /api/community/questions/:id/like
exports.toggleLike = async (req, res) => {
  try {
    const question = await Question.findById(req.params.id);
    if (!question) {
      return res.status(404).json({ message: "Question not found" });
    }
    toggle(question.likedBy, req.user.id);
    question.likes = question.likedBy.length;
    await question.save();
    res.json({ question: await serialize(await loadQuestion(question._id), req.user.id) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// POST /api/community/questions/:id/replies/:replyId/like
exports.toggleReplyLike = async (req, res) => {
  try {
    const question = await Question.findById(req.params.id);
    const reply = question?.replies.id(req.params.replyId);
    if (!reply) {
      return res.status(404).json({ message: "Reply not found" });
    }
    toggle(reply.likedBy, req.user.id);
    reply.likes = reply.likedBy.length;
    await question.save();
    res.json({ question: await serialize(await loadQuestion(question._id), req.user.id) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// PATCH /api/community/questions/:id/solved  (author only)
exports.toggleSolved = async (req, res) => {
  try {
    const question = await Question.findOne({ _id: req.params.id, user: req.user.id });
    if (!question) {
      return res.status(404).json({ message: "Only the person who asked can mark this as solved" });
    }
    question.solved = !question.solved;
    await question.save();
    res.json({ question: await serialize(await loadQuestion(question._id), req.user.id) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// DELETE /api/community/questions/:id  (author only)
exports.deleteQuestion = async (req, res) => {
  try {
    const deleted = await Question.findOneAndDelete({ _id: req.params.id, user: req.user.id });
    if (!deleted) {
      return res.status(404).json({ message: "Question not found" });
    }
    res.json({ message: "Question deleted" });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};
