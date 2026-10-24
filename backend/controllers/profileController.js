const Profile = require("../models/Profile");
const User = require("../models/User");
const Crop = require("../models/Crop");
const Question = require("../models/Question");
const Equipment = require("../models/Equipment");
const UserScheme = require("../models/UserScheme");
const DiseaseScan = require("../models/DiseaseScan");

exports.getProfile = async (req, res) => {
  try {
    const userId = req.user.id;
    const user = await User.findById(userId).select("-password -otpHash -resetPasswordToken");
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    const [profile, crops, questions, replies, listings, schemes, scans] = await Promise.all([
      Profile.findOne({ user: userId }),
      Crop.find({ user: userId }).select("status"),
      Question.countDocuments({ user: userId }),
      Question.countDocuments({ "replies.user": userId }),
      Equipment.countDocuments({ userId }),
      UserScheme.countDocuments({ user: userId }),
      DiseaseScan.countDocuments({ user: userId }),
    ]);

    res.json({
      user,
      profile,
      stats: {
        activeCrops: crops.filter((c) => c.status === "Active").length,
        completedCrops: crops.filter((c) => c.status === "Completed").length,
        forumPosts: questions,
        forumReplies: replies,
        listings,
        schemesApplied: schemes,
        diseaseScans: scans,
      },
    });
  } catch (error) {
    console.error("Get profile error:", error);
    res.status(500).json({ message: "Server error" });
  }
};

exports.saveProfile = async (req, res) => {
  try {
    const userId = req.user.id;
    const { name, state, district, farmArea, crops, languagePreference } = req.body;

    const area = Number(farmArea);
    if (!farmArea || Number.isNaN(area) || area <= 0) {
      return res.status(400).json({ message: "Enter your total farm area in acres" });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    if (name !== undefined) {
      if (String(name).trim().length < 3) {
        return res.status(400).json({ message: "Name must be at least 3 characters" });
      }
      user.name = String(name).trim();
      await user.save();
    }

    // Older accounts may not have a profile document yet
    let profile = await Profile.findOne({ user: userId });
    if (!profile) {
      profile = new Profile({ user: userId, phone: user.phone });
    }

    profile.name = user.name;
    if (state !== undefined) profile.state = state;
    if (district !== undefined) profile.district = String(district).trim();
    profile.farmArea = String(area);
    if (Array.isArray(crops)) profile.crops = crops;
    profile.languagePreference = languagePreference || profile.languagePreference || "English";
    profile.profileCompleted = true;

    await profile.save();

    res.json({ message: "Profile saved", profile, user: { _id: user._id, name: user.name } });
  } catch (error) {
    console.error("Save profile error:", error);
    res.status(500).json({ message: "Server error" });
  }
};
