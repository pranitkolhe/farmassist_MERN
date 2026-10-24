const express = require("express");
const router = express.Router();
const Equipment = require("../models/Equipment");
const User = require("../models/User");
const Profile = require("../models/Profile");
const auth = require("../middleware/authMiddleware");
const optionalAuth = require("../middleware/optionalAuth");

const CATEGORIES = {
  tractor: "🚜", harvester: "🌾", sprayer: "💧", implement: "🔧", irrigation: "💦", other: "📦",
};
const QUALITIES = ["Excellent", "Good", "Fair"];

const parsePrice = (value) => {
  const n = Number(String(value ?? "").replace(/[^\d.]/g, ""));
  return Number.isFinite(n) ? n : 0;
};

const serialize = (item, viewerId) => {
  const obj = item.toObject ? item.toObject() : item;
  return {
    ...obj,
    priceValue: obj.priceValue ?? parsePrice(obj.price),
    isMine: Boolean(viewerId && obj.userId && String(obj.userId) === String(viewerId)),
  };
};

// GET /api/equipment  — public listing, newest first
router.get("/", optionalAuth, async (req, res) => {
  try {
    const equipment = await Equipment.find().sort({ createdAt: -1 }).limit(300);
    res.json(equipment.map((e) => serialize(e, req.user?.id)));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// GET /api/equipment/mine
router.get("/mine", auth, async (req, res) => {
  try {
    const equipment = await Equipment.find({ userId: req.user.id }).sort({ createdAt: -1 });
    res.json(equipment.map((e) => serialize(e, req.user.id)));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// POST /api/equipment  — seller details default to the logged-in user's profile
router.post("/", auth, async (req, res) => {
  try {
    const [user, profile] = await Promise.all([
      User.findById(req.user.id),
      Profile.findOne({ user: req.user.id }),
    ]);

    const name = String(req.body.name || "").trim();
    const category = CATEGORIES[req.body.category] ? req.body.category : "other";
    const priceValue = parsePrice(req.body.price);
    const phone = String(req.body.phone || user?.phone || "").replace(/[^\d+]/g, "");
    const location =
      String(req.body.location || "").trim() ||
      [profile?.district, profile?.state].filter(Boolean).join(", ");

    if (name.length < 3) return res.status(400).json({ message: "Enter the equipment name" });
    if (!priceValue) return res.status(400).json({ message: "Enter a valid price" });
    if (phone.replace(/\D/g, "").length < 10) return res.status(400).json({ message: "Enter a valid contact number" });
    if (!location) return res.status(400).json({ message: "Enter the location" });

    const equipment = await Equipment.create({
      name,
      category,
      price: String(priceValue),
      priceValue,
      quality: QUALITIES.includes(req.body.quality) ? req.body.quality : "Good",
      desc: String(req.body.desc || "").trim().slice(0, 1000),
      location,
      seller: String(req.body.seller || user?.name || "Farmer").trim(),
      phone,
      icon: CATEGORIES[category],
      userId: req.user.id,
    });

    res.status(201).json({ message: "Equipment listed successfully", equipment: serialize(equipment, req.user.id) });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// PATCH /api/equipment/:id/sold  — owner toggles sold / available
router.patch("/:id/sold", auth, async (req, res) => {
  try {
    const item = await Equipment.findOne({ _id: req.params.id, userId: req.user.id });
    if (!item) return res.status(404).json({ message: "Listing not found" });
    item.sold = !item.sold;
    await item.save();
    res.json({ message: item.sold ? "Marked as sold" : "Marked as available", equipment: serialize(item, req.user.id) });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// DELETE /api/equipment/:id  — owner removes the listing
router.delete("/:id", auth, async (req, res) => {
  try {
    const item = await Equipment.findOneAndDelete({ _id: req.params.id, userId: req.user.id });
    if (!item) return res.status(404).json({ message: "Listing not found" });
    res.json({ message: "Listing removed" });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;
