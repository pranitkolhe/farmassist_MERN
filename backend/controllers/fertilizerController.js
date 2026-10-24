const axios = require("axios");
const Crop = require("../models/Crop");
const { getNutrientIdeal, toAcres } = require("../utils/cropData");

const HA_PER_ACRE = 0.4047;

// Approximate subsidised MRP (₹ per bag) — used only for a cost estimate
const PRODUCTS = {
  Urea: { nutrient: "N", content: 0.46, bagKg: 45, bagPrice: 267, grade: "46-0-0" },
  DAP: { nutrient: "P", content: 0.46, nContent: 0.18, bagKg: 50, bagPrice: 1350, grade: "18-46-0" },
  MOP: { nutrient: "K", content: 0.6, bagKg: 50, bagPrice: 1700, grade: "0-0-60" },
};

const STAGES = {
  Basal: { label: "Sowing / Basal", nShare: 1 / 3, pShare: 1, kShare: 1 },
  Vegetative: { label: "Vegetative", nShare: 1 / 3, pShare: 0, kShare: 0 },
  Flowering: { label: "Flowering", nShare: 1 / 3, pShare: 0, kShare: 0 },
  Reproductive: { label: "Grain / Fruit filling", nShare: 0, pShare: 0, kShare: 0 },
  Maturity: { label: "Ripening", nShare: 0, pShare: 0, kShare: 0 },
};

const STAGE_TIMING = {
  Basal: "Mix into the soil at sowing / transplanting, placed 5 cm beside and below the seed row.",
  Vegetative: "Top-dress around 25–30 days after sowing when soil is moist, then irrigate lightly.",
  Flowering: "Apply the last nitrogen split at flower initiation; avoid applying on dry soil.",
  Reproductive: "Soil fertilizer is no longer effective. Use a foliar spray (e.g. 0:0:50 or 13:0:45 at 1%) only if leaves show deficiency.",
  Maturity: "No fertilizer is needed at this stage. Plan the next crop's basal dose from a fresh soil test.",
};

// Round to a practical measuring step: nearest 5 kg for larger doses, nearest 1 kg below 25 kg
const roundDose = (n) => Math.max(0, n >= 25 ? Math.round(n / 5) * 5 : Math.round(n));

function nutrientStatus(actual, ideal) {
  const ratio = ideal > 0 ? actual / ideal : 1;
  if (ratio < 0.75) return "low";
  if (ratio > 1.3) return "high";
  return "optimal";
}

function phStatus(ph) {
  if (ph < 5.5) return "acidic";
  if (ph < 6.0) return "slightly acidic";
  if (ph <= 7.5) return "optimal";
  if (ph <= 8.3) return "alkaline";
  return "strongly alkaline";
}

/**
 * Calculates a fertilizer plan from soil test values. Doses are product
 * quantities per acre; DAP's nitrogen is credited before urea is calculated.
 */
function buildPlan({ crop, stage, n, p, k, ph, acres }) {
  const ideal = getNutrientIdeal(crop);
  const deficit = {
    N: Math.max(0, ideal.N - n),
    P: Math.max(0, ideal.P - p),
    K: Math.max(0, ideal.K - k),
  };

  // kg nutrient needed per acre
  const needN = deficit.N * HA_PER_ACRE;
  const needP = deficit.P * HA_PER_ACRE;
  const needK = deficit.K * HA_PER_ACRE;

  const dapKg = needP / PRODUCTS.DAP.content;
  const ureaKg = Math.max(0, needN - dapKg * PRODUCTS.DAP.nContent) / PRODUCTS.Urea.content;
  const mopKg = needK / PRODUCTS.MOP.content;

  const stageInfo = STAGES[stage] || STAGES.Vegetative;
  const area = acres > 0 ? acres : 1;

  const products = [];
  const addProduct = (name, perAcre, share, purpose) => {
    if (perAcre < 2) return;
    const total = perAcre * area;
    const nowPerAcre = perAcre * share;
    const prod = PRODUCTS[name];
    products.push({
      name,
      grade: prod.grade,
      type: "Chemical",
      purpose,
      perAcreKg: roundDose(perAcre),
      totalKg: roundDose(total),
      applyNowKg: roundDose(nowPerAcre * area),
      bags: Math.max(1, Math.ceil(total / prod.bagKg)),
      cost: Math.ceil(total / prod.bagKg) * prod.bagPrice,
    });
  };

  addProduct("DAP", dapKg, stageInfo.pShare, "Phosphorus for root growth and early vigour");
  addProduct("Urea", ureaKg, stageInfo.nShare, "Nitrogen for leaf and tiller growth (apply in 3 splits)");
  addProduct("MOP", mopKg, stageInfo.kShare, "Potassium for stem strength, grain filling and disease resistance");

  // Soil amendments for pH
  const amendments = [];
  if (ph < 6.0) {
    const perAcre = Math.min(1000, Math.round(((6.5 - ph) * 400) / 50) * 50);
    amendments.push({
      name: "Agricultural lime (CaCO₃)",
      perAcreKg: perAcre,
      totalKg: Math.round(perAcre * area),
      note: "Broadcast and mix into soil 2–3 weeks before sowing. Do not mix with urea or DAP.",
    });
  } else if (ph > 8.0) {
    const perAcre = Math.min(1500, Math.round(((ph - 7.5) * 500) / 50) * 50);
    amendments.push({
      name: "Gypsum (CaSO₄)",
      perAcreKg: perAcre,
      totalKg: Math.round(perAcre * area),
      note: "Apply before the monsoon or a pre-sowing irrigation so it can leach sodium below the root zone.",
    });
  }

  // Organic alternative: replace ~25% of the N requirement with vermicompost (~1.5% N)
  const organicKg = Math.min(2000, Math.max(400, Math.round((needN * 0.25) / 0.015 / 50) * 50));

  const totalCost = products.reduce((s, x) => s + x.cost, 0);
  const allBalanced = products.length === 0 && amendments.length === 0;

  const advice = [];
  if (allBalanced) {
    advice.push(`Your soil already meets the ${crop} requirement. Skip chemical fertilizer this season and add compost to maintain organic matter.`);
  } else {
    if (deficit.N > 0) advice.push(`Nitrogen is ${Math.round(deficit.N)} kg/ha below the ${ideal.N} kg/ha that ${crop} needs.`);
    if (deficit.P > 0) advice.push(`Phosphorus is ${Math.round(deficit.P)} kg/ha below the ideal ${ideal.P} kg/ha.`);
    if (deficit.K > 0) advice.push(`Potassium is ${Math.round(deficit.K)} kg/ha below the ideal ${ideal.K} kg/ha.`);
    if (ph < 6.0) advice.push(`Soil pH ${ph} is acidic — correct it with lime so the fertilizer you apply is actually absorbed.`);
    if (ph > 8.0) advice.push(`Soil pH ${ph} is alkaline — gypsum improves soil structure and nutrient uptake.`);
  }

  return {
    crop,
    stage,
    stageLabel: stageInfo.label,
    acres: area,
    ideal,
    actual: { N: n, P: p, K: k, pH: ph },
    deficits: { N: Math.round(deficit.N), P: Math.round(deficit.P), K: Math.round(deficit.K), pH: Number((ideal.pH - ph).toFixed(2)) },
    status: { N: nutrientStatus(n, ideal.N), P: nutrientStatus(p, ideal.P), K: nutrientStatus(k, ideal.K), pH: phStatus(ph) },
    products,
    amendments,
    organic: {
      name: "Vermicompost or well-rotted FYM + bio-fertilizers (Azotobacter & PSB)",
      perAcreKg: organicKg,
      totalKg: Math.round(organicKg * area),
      note: "Apply 2–3 weeks before sowing or at the first weeding. Lets you cut chemical nitrogen by about a quarter.",
    },
    timing: STAGE_TIMING[stage] || STAGE_TIMING.Vegetative,
    totalCost,
    advice,
  };
}

/**
 * POST /api/fertilizers/recommend
 * body: { crop, stage?, actual_n, actual_p, actual_k, actual_ph, acres? }
 */
exports.getFertilizerRecommendation = async (req, res) => {
  try {
    const { crop, actual_n, actual_p, actual_k, actual_ph } = req.body;
    if (!crop) {
      return res.status(400).json({ message: "crop is required" });
    }

    const n = Number(actual_n);
    const p = Number(actual_p);
    const k = Number(actual_k);
    const ph = Number(actual_ph);
    if ([n, p, k].some((v) => !Number.isFinite(v) || v < 0) || !Number.isFinite(ph) || ph < 3 || ph > 11) {
      return res.status(400).json({ message: "Enter valid N, P, K (kg/ha) and pH (3–11) values" });
    }

    const plan = buildPlan({
      crop: String(crop).trim(),
      stage: req.body.stage || "Vegetative",
      n, p, k, ph,
      acres: Number(req.body.acres) || 1,
    });

    // The ML model (if running) classifies the primary fertilizer; it complements the calculated plan.
    try {
      const ml = await axios.post(
        `${process.env.FERTILIZER_ML_URL || "http://127.0.0.1:5005"}/predict`,
        { crop: plan.crop, actual_n: n, actual_p: p, actual_k: k, actual_ph: ph },
        { timeout: 3000 }
      );
      if (ml.data?.fertilizer) {
        plan.mlRecommendation = ml.data.fertilizer;
      }
    } catch {
      // ML service optional
    }

    res.json(plan);
  } catch (error) {
    console.error("Fertilizer error:", error);
    res.status(500).json({ message: "Could not calculate fertilizer plan" });
  }
};

/**
 * GET /api/fertilizers/crops
 * Supported crop names plus the farmer's active crops (with their soil values).
 */
exports.getSupportedCrops = async (req, res) => {
  const base = [
    "Wheat", "Rice", "Maize", "Cotton", "Sugarcane", "Soybean", "Tomato", "Potato", "Onion",
    "Barley", "Groundnut", "Mustard", "Jowar (Sorghum)", "Bajra (Pearl Millet)", "Ragi (Finger Millet)",
    "Gram (Chana)", "Tur (Arhar)", "Moong", "Urad", "Masoor", "Sunflower", "Sesame (Til)", "Chilli",
    "Brinjal", "Cabbage", "Cauliflower", "Watermelon", "Banana", "Mango", "Grapes", "Orange", "Guava",
  ];

  let myCrops = [];
  try {
    const crops = await Crop.find({ user: req.user.id, status: "Active" });
    myCrops = crops.map((c) => ({
      id: c._id,
      cropName: c.cropName,
      stage: c.currentStage,
      nitrogen: c.nitrogen,
      phosphorus: c.phosphorus,
      potassium: c.potassium,
      acres: Number(toAcres(c.area, c.unit).toFixed(2)),
    }));
  } catch {
    // ignore
  }

  const crops = [...new Set([...myCrops.map((c) => c.cropName), ...base])];
  res.json({ crops, myCrops });
};
