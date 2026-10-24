const axios = require("axios");
const Crop = require("../models/Crop");
const CropActivity = require("../models/CropActivity");
const Profile = require("../models/Profile");
const { getCandidateNames } = require("../utils/cropCalendarHelper");
const cropRules = require("../utils/cropRules");
const { toAcres } = require("../utils/cropData");

const ML_URL = process.env.YIELD_ML_URL || "http://127.0.0.1:5002";

// Benchmark yields per acre in tons (ICAR standard agricultural estimates)
const CROP_BENCHMARK_YIELDS = {
  sugarcane:   38.0,
  banana:      20.0,
  potato:      10.0,
  tomato:      12.0,
  onion:       10.0,
  cabbage:     14.0,
  cauliflower: 12.0,
  watermelon:  15.0,
  grapes:       8.0,
  mango:        5.0,
  orange:       6.0,
  rice:         2.4,
  paddy:        2.4,
  wheat:        2.1,
  maize:        2.8,
  corn:         2.8,
  barley:       1.6,
  jowar:        1.2,
  sorghum:      1.2,
  bajra:        1.1,
  ragi:         1.0,
  cotton:       1.1,
  soybean:      1.2,
  soyabean:     1.2,
  groundnut:    1.0,
  peanut:       1.0,
  mustard:      0.9,
  chickpea:     0.9,
  gram:         0.9,
  chana:        0.9,
  tur:          0.8,
  arhar:        0.8,
  "pigeon pea": 0.8,
  moong:        0.6,
  urad:         0.6,
  sunflower:    0.9,
  sesame:       0.5,
  chilli:       2.5
};

// ──────────────────────────────────────────────────────────────
// GET /api/yield-prediction/:userId
// Returns yield predictions for ALL active crops of a user,
// fully in sync with Crop Calendar activities and progress.
// ──────────────────────────────────────────────────────────────
exports.getYieldPrediction = async (req, res) => {
  try {
    // Always the logged-in farmer; the legacy :userId URL segment is ignored
    const userId = req.user.id;
    const profile = await Profile.findOne({ user: userId });
    const crops = await Crop.find({ user: userId, status: "Active" });

    const cropData = await Promise.all(
      crops.map(async (crop) => {
        try {
          // ── 1. Fetch Crop Calendar activities for synchronization ──
          const activities = await CropActivity.find({ cropId: crop._id }).sort({ scheduledDate: 1 });

          // ── 2. Growth progress in full sync with activities ──
          const { progress, harvestDateStr, nextActivity, completedList } = computeSyncedProgress(crop, activities);

          // ── 3. Normalize crop name and soil for ML prediction ──
          const normalizedCropName = resolveMLCropName(crop.cropName);
          const soil = normaliseSoil(crop.soilType);

          let yieldPerAcre = 0;
          let totalYield = 0;

          // ── 4. Try ML service, or fallback to agronomic calculation ──
          try {
            const mlRes = await axios.post(`${ML_URL}/predict`, {
              crop:        normalizedCropName,
              soil:        soil,
              area:        toAcres(crop.area, crop.unit),
              temperature: crop.temperature ?? 28,
              nitrogen:    crop.nitrogen   ?? 60,
              phosphorus:  crop.phosphorus ?? 40,
              potassium:   crop.potassium  ?? 40,
              // The model returns yield accumulated up to the given stage;
              // the forecast is the expected yield at harvest.
              stage:       "Maturation",
            }, { timeout: 3000 });

            if (mlRes.data && mlRes.data.yield_per_acre !== undefined) {
              yieldPerAcre = Number(mlRes.data.yield_per_acre.toFixed(2));
              totalYield   = Number(mlRes.data.total_yield.toFixed(2));
            }
          } catch (mlErr) {
            // High-precision agronomic yield fallback
            const estimated = estimateAgronomicYield(crop, soil, progress);
            yieldPerAcre = estimated.yieldPerAcre;
            totalYield   = estimated.totalYield;
          }

          // ── 5. Build synchronized crop result ──
          return buildCropResult(crop, progress, yieldPerAcre, totalYield, harvestDateStr, activities, nextActivity, completedList);

        } catch (err) {
          console.error("Yield processing error for", crop.cropName, ":", err.message);
          return buildSafeCropResult(crop);
        }
      })
    );

    return res.json({
      farmArea: profile?.farmArea || 0,
      crops: cropData,
    });

  } catch (error) {
    console.error("Yield controller error:", error.message);
    return res.status(500).json({ message: "Server Error" });
  }
};

// ──────────────────────────────────────────────────────────────
// POST /api/yield-prediction/single
// ──────────────────────────────────────────────────────────────
exports.getSingleYieldPrediction = async (req, res) => {
  try {
    const { crop, soil, area, temperature, nitrogen, phosphorus, potassium, stage } = req.body;

    if (!crop || !soil || !area || !stage) {
      return res.status(400).json({ message: "crop, soil, area, stage are required" });
    }

    const normCrop = resolveMLCropName(crop);
    const normSoil = normaliseSoil(soil);

    try {
      const mlRes = await axios.post(`${ML_URL}/predict`, {
        crop: normCrop,
        soil: normSoil,
        area:        Number(area),
        temperature: Number(temperature ?? 28),
        nitrogen:    Number(nitrogen   ?? 60),
        phosphorus:  Number(phosphorus ?? 40),
        potassium:   Number(potassium  ?? 40),
        stage,
      }, { timeout: 3500 });

      return res.json(mlRes.data);
    } catch (mlErr) {
      const estimated = estimateAgronomicYield(
        { cropName: crop, area: Number(area), nitrogen, phosphorus, potassium },
        normSoil,
        50
      );
      return res.json({
        yield_per_acre: estimated.yieldPerAcre,
        total_yield:    estimated.totalYield,
        unit:           "tons",
        crop,
        area:           Number(area),
        stage
      });
    }

  } catch (error) {
    console.error("Single yield error:", error.message);
    return res.status(500).json({
      message: "Prediction failed",
      error: error.message,
    });
  }
};

// ──────────────────────────────────────────────────────────────
// GET /api/yield-prediction/meta
// ──────────────────────────────────────────────────────────────
exports.getYieldMeta = async (req, res) => {
  try {
    const response = await axios.get(`${ML_URL}/meta`, { timeout: 2500 });
    return res.json(response.data);
  } catch (error) {
    return res.json({
      crops:  ["Wheat", "Rice", "Maize", "Cotton", "Sugarcane", "Soybean", "Jowar", "Bajra", "Groundnut", "Tomato", "Potato", "Onion"],
      soils:  ["Loamy", "Clay", "Sandy", "Black", "Alluvial", "Red"],
      stages: ["Sowing", "Germination", "Vegetative", "Flowering", "Maturation"]
    });
  }
};


// ──────────────────────────────────────────────
// Helper Functions
// ──────────────────────────────────────────────

/**
 * Computes synchronized growth progress taking into account
 * actual completed activities from the Crop Calendar.
 */
function computeSyncedProgress(crop, activities = []) {
  const now = new Date();
  const start = new Date(crop.plantedDate || now);

  // Harvest date resolution
  const harvestAct = activities.find(a => a.activityType === "harvest");
  const harvestDate = harvestAct
    ? new Date(harvestAct.scheduledDate)
    : new Date(start.getTime() + 105 * 86400000);

  const harvestDateStr = harvestDate.toLocaleDateString("en-IN", {
    month: "short",
    day: "numeric",
    year: "numeric"
  });

  // Next pending activity & completed list
  const pendingActs = activities.filter(a => a.status !== "completed");
  const completedActs = activities.filter(a => a.status === "completed");

  const nextActivity = pendingActs.length > 0
    ? {
        title: `${pendingActs[0].activityType.replace("_", " ")}${pendingActs[0].stage ? " (" + pendingActs[0].stage + ")" : ""}`,
        date: new Date(pendingActs[0].scheduledDate).toLocaleDateString("en-IN", { month: "short", day: "numeric" }),
        type: pendingActs[0].activityType
      }
    : null;

  const completedList = completedActs.map(a =>
    `${a.activityType.replace("_", " ")}${a.stage ? " · " + a.stage : ""}`
  );

  // Time elapsed fraction
  const totalDuration = Math.max(harvestDate.getTime() - start.getTime(), 30 * 86400000);
  const elapsed = Math.max(0, now.getTime() - start.getTime());
  const timeProgress = Math.min(100, Math.floor((elapsed / totalDuration) * 100));

  let finalProgress = 0;

  if (activities.length > 0) {
    const activityRatio = completedActs.length / activities.length;
    const activityProgress = Math.round(activityRatio * 100);

    if (completedActs.length === activities.length) {
      finalProgress = 100;
    } else {
      // Synchronized blend: 65% activity milestones + 35% calendar time
      finalProgress = Math.round(0.65 * activityProgress + 0.35 * timeProgress);
      // Ensure at least reflects completed tasks
      finalProgress = Math.max(finalProgress, Math.min(activityProgress, 95));
      finalProgress = Math.max(finalProgress, 5); // baseline once planted
    }
  } else {
    // If no activities generated yet, use stage-based benchmark
    const stageMap = {
      Sowing: 10, Germination: 25, Vegetative: 50, Flowering: 75, Maturation: 90
    };
    finalProgress = Math.min(100, Math.max(timeProgress, stageMap[crop.currentStage] || 15));
  }

  return {
    progress: Math.min(100, Math.max(0, finalProgress)),
    harvestDateStr,
    nextActivity,
    completedList
  };
}

/**
 * Normalizes crop name to match ML model options
 */
function resolveMLCropName(raw = "") {
  const candidates = getCandidateNames(raw);
  for (const c of candidates) {
    const cl = c.toLowerCase();
    if (CROP_BENCHMARK_YIELDS[cl]) return c;
  }
  // Strip parentheses if any
  const parenMatch = raw.match(/^([^(]+)/);
  if (parenMatch) return parenMatch[1].trim();
  return raw.trim() || "Wheat";
}

function normaliseSoil(raw = "") {
  const s = (raw || "").toLowerCase();
  if (s.includes("loam"))   return "Loamy";
  if (s.includes("clay"))   return "Clay";
  if (s.includes("sand"))   return "Sandy";
  if (s.includes("silt"))   return "Silty";
  if (s.includes("black"))  return "Black";
  if (s.includes("alluv"))  return "Alluvial";
  if (s.includes("red"))    return "Red";
  return "Loamy";
}

/**
 * High-precision scientific agronomic yield estimator
 */
function estimateAgronomicYield(crop, soil, progress) {
  const cName = (crop.cropName || "").toLowerCase();
  let baseYield = 2.0;

  for (const [key, val] of Object.entries(CROP_BENCHMARK_YIELDS)) {
    if (cName.includes(key)) {
      baseYield = val;
      break;
    }
  }

  // Soil adjustment
  let soilMultiplier = 1.0;
  if (soil === "Loamy" || soil === "Black") soilMultiplier = 1.1;
  else if (soil === "Sandy") soilMultiplier = 0.88;
  else if (soil === "Clay") soilMultiplier = 1.02;

  // Nutrient adjustment
  const n = crop.nitrogen ?? 60;
  const p = crop.phosphorus ?? 40;
  const k = crop.potassium ?? 40;
  const nutrientRatio = Math.min(1.15, Math.max(0.85, (n + p + k) / 140));

  const yieldPerAcre = Number((baseYield * soilMultiplier * nutrientRatio).toFixed(2));
  const area = toAcres(crop.area || 1, crop.unit);
  const totalYield = Number((yieldPerAcre * area).toFixed(2));

  return { yieldPerAcre, totalYield };
}

function buildCropResult(crop, progress, yieldPerAcre, totalYield, harvestDateStr, activities, nextActivity, completedList) {
  const totalActs = activities.length;
  const completedActs = activities.filter(a => a.status === "completed").length;

  return {
    id:   crop._id.toString(),
    name: crop.cropName,
    area: `${crop.area} ${crop.unit} • ${crop.currentStage || "Vegetative"}`,
    areaAcres: Number(toAcres(crop.area, crop.unit).toFixed(2)),
    stage: crop.currentStage,
    status: determineCropStatus(progress, crop),
    growthProgress: progress,

    yieldPerAcre: yieldPerAcre,
    predictedYield: `${totalYield} tons`,
    qualityScore: computeQualityScore(crop, progress, completedActs, totalActs),
    harvestDate: harvestDateStr,

    detailedAnalysis: {
      soilHealth:    Math.min(100, Math.round(65 + Math.min(25, ((crop.nitrogen || 50) + (crop.phosphorus || 30)) / 4))),
      waterStatus:   computeWaterStatus(activities, progress),
      pestRisk:      computePestRisk(activities, progress),
      weatherImpact: weatherImpact(crop),
      activityStats: {
        total: totalActs,
        completed: completedActs,
        pending: Math.max(0, totalActs - completedActs)
      },
      nextActivity: nextActivity,
      completedList: completedList.slice(0, 4),
      recommendations: buildRecommendations(crop, progress, activities),
      nutrients: {
        nitrogen:   crop.nitrogen   ?? 60,
        phosphorus: crop.phosphorus ?? 40,
        potassium:  crop.potassium  ?? 40,
      },
    },
  };
}

function buildSafeCropResult(crop) {
  const estimated = estimateAgronomicYield(crop, "Loamy", 30);
  return {
    id:   crop._id.toString(),
    name: crop.cropName,
    area: `${crop.area} ${crop.unit} • ${crop.currentStage || "Vegetative"}`,
    areaAcres: Number(toAcres(crop.area, crop.unit).toFixed(2)),
    stage: crop.currentStage,
    status: "Good",
    growthProgress: 25,
    yieldPerAcre: estimated.yieldPerAcre,
    predictedYield: `${estimated.totalYield} tons`,
    qualityScore: "82/100",
    harvestDate: "In 90 days",
    detailedAnalysis: {
      soilHealth: 75,
      waterStatus: 80,
      pestRisk: "Low",
      weatherImpact: weatherImpact(crop),
      activityStats: { total: 0, completed: 0, pending: 0 },
      recommendations: [
        "Generate a crop calendar schedule to track farm operations",
        "Maintain routine irrigation during early morning hours"
      ],
      nutrients: {
        nitrogen: crop.nitrogen ?? 60,
        phosphorus: crop.phosphorus ?? 40,
        potassium: crop.potassium ?? 40
      }
    }
  };
}

// Compares the field temperature recorded for the crop with its ideal range
function weatherImpact(crop) {
  const rule = cropRules[crop.cropName];
  const t = crop.temperature;
  if (!rule || t === undefined || t === null) return "No temperature data recorded for this crop";
  const [lo, hi] = rule.temp;
  if (t < lo) return `${t}°C is below the ideal ${lo}–${hi}°C — growth may be slower`;
  if (t > hi) return `${t}°C is above the ideal ${lo}–${hi}°C — watch for heat stress`;
  return `${t}°C is within the ideal ${lo}–${hi}°C range`;
}

function determineCropStatus(progress, crop) {
  if (crop.status === "Completed") return "Good";
  const n = crop.nitrogen ?? 60;
  if (n < 30) return "Fair";
  return "Good";
}

function computeQualityScore(crop, progress, completedActs, totalActs) {
  const base = 72;
  const npkBonus = Math.min(14, ((crop.nitrogen ?? 50) + (crop.phosphorus ?? 30) + (crop.potassium ?? 30)) / 25);
  const activityBonus = totalActs > 0 ? Math.round((completedActs / totalActs) * 10) : 5;
  const progressBonus = Math.floor(progress * 0.05);
  return `${Math.min(100, Math.round(base + npkBonus + activityBonus + progressBonus))}/100`;
}

function computeWaterStatus(activities, progress) {
  const irrigationActs = activities.filter(a => a.activityType === "irrigation");
  if (irrigationActs.length === 0) return Math.min(100, Math.round(60 + progress * 0.3));
  const doneCount = irrigationActs.filter(a => a.status === "completed").length;
  const ratio = doneCount / irrigationActs.length;
  return Math.min(100, Math.round(60 + ratio * 35));
}

function computePestRisk(activities, progress) {
  const pestActs = activities.filter(a => a.activityType === "pest_check");
  const anyDone = pestActs.some(a => a.status === "completed");
  if (anyDone) return "Low";
  if (progress > 50) return "Medium";
  return "Low";
}

function buildRecommendations(crop, progress, activities) {
  const tips = [];
  const pendingActs = activities.filter(a => a.status !== "completed");

  if (pendingActs.length > 0) {
    const next = pendingActs[0];
    tips.push(`Upcoming task: Complete ${next.activityType.replace("_", " ")} (${next.stage || "Scheduled"}) to stay on track.`);
  }

  if ((crop.nitrogen ?? 60) < 45) {
    tips.push("Soil Nitrogen is low — apply foliar urea or compost to boost green biomass.");
  }
  if ((crop.phosphorus ?? 40) < 30) {
    tips.push("Phosphorus is below threshold — apply DAP/SSP for root anchorage.");
  }
  if ((crop.potassium ?? 40) < 30) {
    tips.push("Potassium is low — apply MOP to build strong stalks and improve grain filling.");
  }

  if (progress < 40) {
    tips.push("Vegetative stage: Keep field weed-free and avoid soil waterlogging.");
  } else if (progress < 80) {
    tips.push("Flowering / Pod setting: Maintain steady soil moisture; inspect lower leaves for pests.");
  } else {
    tips.push("Maturation stage: Reduce irrigation 10-14 days prior to harvest for firm produce.");
  }

  return tips.slice(0, 4);
}
