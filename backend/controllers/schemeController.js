const Scheme = require("../models/Scheme");
const UserScheme = require("../models/UserScheme");
const Profile = require("../models/Profile");
const Crop = require("../models/Crop");
const getCurrentSeason = require("../utils/getSeason");

const SMALL_FARMER_ACRES = 4.94; // 2 hectares

/**
 * Evaluates a scheme against the farmer's profile. Returns
 * { eligible: true|false|null, reasons: [] } — null means "cannot tell".
 */
function evaluate(scheme, ctx) {
  const name = (scheme.name || "").toUpperCase();
  const { acres, activeCrops, season, profileComplete } = ctx;
  const reasons = [];

  if (!profileComplete) {
    return { eligible: null, reasons: ["Complete your profile (farm area) to check eligibility"] };
  }

  const ownsLand = acres > 0;

  switch (true) {
    case name.includes("PM-KISAN"):
      reasons.push(`You hold ${acres} acres of farmland`);
      if (acres <= SMALL_FARMER_ACRES) reasons.push("Small/marginal farmers get priority");
      return { eligible: ownsLand, reasons };

    case name.includes("PMFBY"):
      if (activeCrops.length) {
        reasons.push(`Your ${activeCrops.slice(0, 2).join(", ")} crop${activeCrops.length > 1 ? "s" : ""} can be insured`);
        reasons.push(`Enrol for the ${season} season before the cut-off date`);
        return { eligible: true, reasons };
      }
      return { eligible: false, reasons: ["Add an active crop to insure it under PMFBY"] };

    case name === "KCC" || name.includes("KISAN CREDIT"):
    case name.includes("INTEREST SUBVENTION"):
    case name.includes("KUSUM"):
      reasons.push(ownsLand ? `Land holding of ${acres} acres qualifies` : "Requires cultivable land");
      return { eligible: ownsLand, reasons };

    case name.includes("PKVY"):
      reasons.push("Available through a cluster of farmers adopting organic farming");
      return { eligible: ownsLand, reasons };

    default:
      return { eligible: ownsLand, reasons: ownsLand ? ["Open to all cultivating farmers"] : [] };
  }
}

// GET /api/schemes  (optional auth → personalised eligibility and applied status)
exports.getAllSchemes = async (req, res) => {
  try {
    const schemes = await Scheme.find().lean();

    if (!req.user?.id) {
      return res.json(schemes.map((s) => ({ ...s, eligible: null, reasons: [], applied: false })));
    }

    const [profile, crops, applications] = await Promise.all([
      Profile.findOne({ user: req.user.id }),
      Crop.find({ user: req.user.id, status: "Active" }).select("cropName"),
      UserScheme.find({ user: req.user.id }),
    ]);

    const ctx = {
      acres: Number(profile?.farmArea) || 0,
      activeCrops: crops.map((c) => c.cropName),
      season: getCurrentSeason(),
      profileComplete: Boolean(profile?.profileCompleted),
    };
    const appliedMap = new Map(applications.map((a) => [String(a.scheme), a]));

    res.json(
      schemes.map((s) => {
        const app = appliedMap.get(String(s._id));
        return {
          ...s,
          ...evaluate(s, ctx),
          applied: Boolean(app),
          appliedDate: app?.appliedDate || null,
          applicationStatus: app?.status || null,
        };
      })
    );
  } catch (err) {
    res.status(500).json({ message: "Error fetching schemes" });
  }
};

exports.applyForScheme = async (req, res) => {
  try {
    const userId = req.user.id;
    const { schemeId } = req.body;

    const scheme = await Scheme.findById(schemeId);
    if (!scheme) {
      return res.status(404).json({ message: "Scheme not found" });
    }

    const alreadyApplied = await UserScheme.findOne({ user: userId, scheme: schemeId });
    if (alreadyApplied) {
      return res.json({ message: "Already marked as applied", application: alreadyApplied });
    }

    const application = await UserScheme.create({ user: userId, scheme: schemeId });
    res.status(201).json({ message: "Application tracked", application });
  } catch (err) {
    res.status(500).json({ message: "Error applying for scheme" });
  }
};

// DELETE /api/schemes/apply/:schemeId — stop tracking an application
exports.withdrawScheme = async (req, res) => {
  try {
    await UserScheme.deleteOne({ user: req.user.id, scheme: req.params.schemeId });
    res.json({ message: "Removed from your applications" });
  } catch (err) {
    res.status(500).json({ message: "Error updating application" });
  }
};

exports.getUserSchemes = async (req, res) => {
  try {
    const schemes = await UserScheme.find({ user: req.user.id }).populate("scheme");
    res.json(schemes.filter((s) => s.scheme));
  } catch (err) {
    res.status(500).json({ message: "Error fetching user schemes" });
  }
};
