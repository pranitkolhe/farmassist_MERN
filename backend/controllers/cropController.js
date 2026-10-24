const Crop = require("../models/Crop");
const CropActivity = require("../models/CropActivity");
const cropRules = require("../utils/cropRules");
const getCurrentSeason = require("../utils/getSeason");

const STAGES = ["Sowing", "Germination", "Vegetative", "Flowering", "Maturation"];

// Builds a non-blocking suitability warning from season, temperature and soil rules
function suitabilityWarning(cropName, temperature, soilType) {
  const rule = cropRules[cropName];
  if (!rule) return null;

  const season = getCurrentSeason();
  const reasons = [];
  if (!rule.seasons.includes(season)) {
    reasons.push(`Usually grown in ${rule.seasons.join("/")} season (current: ${season})`);
  }
  if (temperature !== undefined && (temperature < rule.temp[0] || temperature > rule.temp[1])) {
    reasons.push(`Ideal temperature is ${rule.temp[0]}–${rule.temp[1]}°C (current: ${temperature}°C)`);
  }
  if (soilType && !rule.soil.includes(soilType)) {
    reasons.push(`Prefers ${rule.soil.join(" or ")} soil`);
  }
  return reasons.length ? { message: `${cropName} may not be ideal right now`, reasons } : null;
}

const findOwnCrop = (id, userId) => Crop.findOne({ _id: id, user: userId });

// ================= ADD CROP =================
exports.addCrop = async (req, res) => {
  try {
    const {
      cropName, area, unit, plantedDate, currentStage,
      soilType, temperature, nitrogen, phosphorus, potassium,
    } = req.body;

    const name = String(cropName || "").trim();
    const numbers = { area, temperature, nitrogen, phosphorus, potassium };
    const missing = Object.entries(numbers)
      .filter(([, v]) => v === undefined || v === "" || Number.isNaN(Number(v)))
      .map(([k]) => k);

    if (!name || !plantedDate || !soilType || missing.length) {
      return res.status(400).json({
        message: `Please fill all required fields${missing.length ? ` (${missing.join(", ")})` : ""}`,
      });
    }
    if (Number(area) <= 0) {
      return res.status(400).json({ message: "Area must be greater than 0" });
    }
    if (currentStage && !STAGES.includes(currentStage)) {
      return res.status(400).json({ message: "Invalid crop stage" });
    }

    const crop = await Crop.create({
      user: req.user.id,
      cropName: name,
      area: Number(area),
      unit: unit === "Hectares" ? "Hectares" : "Acres",
      plantedDate,
      currentStage: currentStage || "Sowing",
      soilType,
      temperature: Number(temperature),
      nitrogen: Number(nitrogen),
      phosphorus: Number(phosphorus),
      potassium: Number(potassium),
    });

    res.status(201).json({
      message: "Crop added successfully",
      crop,
      warning: suitabilityWarning(name, Number(temperature), soilType),
    });
  } catch (error) {
    console.error("ADD CROP ERROR:", error);
    res.status(500).json({ message: "Could not save crop" });
  }
};

// ================= GET USER CROPS =================
exports.getUserCrops = async (req, res) => {
  try {
    const crops = await Crop.find({ user: req.user.id }).sort({ status: 1, plantedDate: -1 });
    res.json(crops);
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
};

// ================= UPDATE CROP =================
exports.updateCrop = async (req, res) => {
  try {
    const crop = await findOwnCrop(req.params.id, req.user.id);
    if (!crop) {
      return res.status(404).json({ message: "Crop not found" });
    }

    const { currentStage, area, unit, nitrogen, phosphorus, potassium, soilType } = req.body;
    if (currentStage !== undefined) {
      if (!STAGES.includes(currentStage)) {
        return res.status(400).json({ message: "Invalid crop stage" });
      }
      crop.currentStage = currentStage;
    }
    if (area !== undefined && Number(area) > 0) crop.area = Number(area);
    if (unit === "Acres" || unit === "Hectares") crop.unit = unit;
    if (soilType) crop.soilType = soilType;
    for (const [key, val] of Object.entries({ nitrogen, phosphorus, potassium })) {
      if (val !== undefined && !Number.isNaN(Number(val))) crop[key] = Number(val);
    }

    await crop.save();
    res.json({ message: "Crop updated", crop });
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
};

// ================= MARK AS COMPLETED =================
exports.completeCrop = async (req, res) => {
  try {
    const crop = await findOwnCrop(req.params.id, req.user.id);
    if (!crop) {
      return res.status(404).json({ message: "Crop not found" });
    }

    crop.status = "Completed";
    crop.currentStage = "Maturation";
    crop.harvestedDate = new Date();
    await crop.save();

    res.json({ message: "Crop marked as harvested", crop });
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
};

// ================= DELETE CROP =================
exports.deleteCrop = async (req, res) => {
  try {
    const crop = await Crop.findOneAndDelete({ _id: req.params.id, user: req.user.id });
    if (!crop) {
      return res.status(404).json({ message: "Crop not found" });
    }
    // Remove its calendar so orphaned tasks don't show up elsewhere
    await CropActivity.deleteMany({ cropId: crop._id });

    res.json({ message: "Crop deleted successfully" });
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
};

// ================= GET SEASONAL CROPS =================
exports.getSeasonalCrops = (req, res) => {
  try {
    const season = getCurrentSeason();
    const all = Object.keys(cropRules);
    const crops = all.filter((crop) => cropRules[crop].seasons.includes(season));

    res.json({
      season,
      crops,
      otherCrops: all.filter((c) => !crops.includes(c)),
      rules: cropRules,
    });
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
};
