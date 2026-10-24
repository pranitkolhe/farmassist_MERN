const Crop = require("../models/Crop");
const CropActivity = require("../models/CropActivity");
const Question = require("../models/Question");
const Profile = require("../models/Profile");
const User = require("../models/User");
const Scheme = require("../models/Scheme");
const UserScheme = require("../models/UserScheme");
const DiseaseScan = require("../models/DiseaseScan");
const getCurrentSeason = require("../utils/getSeason");

const DAY = 86400000;
const ACTIVITY_LABEL = {
  fertilizer: "Fertilizer",
  irrigation: "Irrigation",
  pest_check: "Pest check",
  harvest: "Harvest",
};

// GET /api/dashboard — everything the home screen needs in one request
exports.getDashboard = async (req, res) => {
  try {
    const userId = req.user.id;
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    const [user, profile, crops, myQuestions, schemes, applications, scans] = await Promise.all([
      User.findById(userId).select("name phone createdAt"),
      Profile.findOne({ user: userId }),
      Crop.find({ user: userId }),
      Question.find({ user: userId }).populate("replies.user", "name").sort({ updatedAt: -1 }).limit(20),
      Scheme.find().select("name fullName amount"),
      UserScheme.find({ user: userId }).select("scheme"),
      DiseaseScan.find({ user: userId, createdAt: { $gte: new Date(now - 14 * DAY) } }).sort({ createdAt: -1 }).limit(5),
    ]);

    const active = crops.filter((c) => c.status === "Active");
    const cropName = new Map(crops.map((c) => [String(c._id), c.cropName]));

    const activities = await CropActivity.find({
      user: userId,
      cropId: { $in: active.map((c) => c._id) },
      status: { $ne: "completed" },
      scheduledDate: { $lte: new Date(now.getTime() + 7 * DAY) },
    }).sort({ scheduledDate: 1 });

    const tasks = activities.map((a) => ({
      id: a._id,
      cropId: a.cropId,
      crop: cropName.get(String(a.cropId)) || "Crop",
      type: a.activityType,
      label: ACTIVITY_LABEL[a.activityType] || a.activityType,
      stage: a.stage,
      date: a.scheduledDate,
      overdue: a.scheduledDate < startOfToday,
    }));

    const alerts = [];
    const overdue = tasks.filter((t) => t.overdue);
    if (overdue.length) {
      alerts.push({
        type: "task",
        severity: "warning",
        icon: "⏰",
        text: `${overdue.length} overdue task${overdue.length > 1 ? "s" : ""}: ${overdue
          .slice(0, 2)
          .map((t) => `${t.label} for ${t.crop}`)
          .join(", ")}`,
        time: overdue[0].date,
        link: "/crop-calendar",
      });
    }
    const upcoming = tasks.filter((t) => !t.overdue);
    if (upcoming.length) {
      const t = upcoming[0];
      alerts.push({
        type: "task",
        severity: "info",
        icon: "📅",
        text: `Next task: ${t.label} for ${t.crop}${t.stage ? ` (${t.stage})` : ""}`,
        time: t.date,
        link: "/crop-calendar",
      });
    }

    // Replies from other farmers on my questions in the last 7 days
    for (const q of myQuestions) {
      const fresh = q.replies.filter(
        (r) => String(r.user?._id) !== String(userId) && r.createdAt > new Date(now - 7 * DAY)
      );
      if (fresh.length) {
        alerts.push({
          type: "community",
          severity: "info",
          icon: "💬",
          text: `${fresh.length} new repl${fresh.length > 1 ? "ies" : "y"} on "${q.title}"`,
          time: fresh[fresh.length - 1].createdAt,
          link: "/community",
        });
      }
      if (alerts.filter((a) => a.type === "community").length >= 2) break;
    }

    for (const scan of scans) {
      if (scan.healthy) continue;
      alerts.push({
        type: "disease",
        severity: /severe/i.test(scan.severity || "") ? "warning" : "info",
        icon: "🦠",
        text: `${scan.disease} detected${scan.crop ? ` on ${scan.crop}` : ""} — follow the treatment plan`,
        time: scan.createdAt,
        link: "/disease-detection",
      });
      break;
    }

    const appliedIds = new Set(applications.map((a) => String(a.scheme)));
    const notApplied = schemes.filter((s) => !appliedIds.has(String(s._id)));
    if (profile?.profileCompleted && notApplied.length) {
      alerts.push({
        type: "scheme",
        severity: "info",
        icon: "📋",
        text: `${notApplied.length} government scheme${notApplied.length > 1 ? "s" : ""} you haven't applied for yet, including ${notApplied[0].name}`,
        time: null,
        link: "/gov-schemes",
      });
    }

    if (!active.length) {
      alerts.push({
        type: "setup",
        severity: "info",
        icon: "🌱",
        text: "Add your first crop to get a personalised calendar, fertilizer plan and yield forecast",
        time: null,
        link: "/add-crop",
      });
    }

    res.json({
      user: { name: user?.name, memberSince: user?.createdAt },
      profile: profile
        ? { state: profile.state, district: profile.district, farmArea: profile.farmArea, completed: profile.profileCompleted }
        : null,
      season: getCurrentSeason(),
      stats: {
        activeCrops: active.length,
        completedCrops: crops.length - active.length,
        pendingTasks: tasks.length,
        overdueTasks: overdue.length,
        schemesApplied: appliedIds.size,
      },
      activeCrops: active.map((c) => ({
        id: c._id,
        name: c.cropName,
        stage: c.currentStage,
        area: c.area,
        unit: c.unit,
        plantedDate: c.plantedDate,
      })),
      tasks: tasks.slice(0, 6),
      alerts,
    });
  } catch (error) {
    console.error("Dashboard error:", error);
    res.status(500).json({ message: "Could not load dashboard" });
  }
};
