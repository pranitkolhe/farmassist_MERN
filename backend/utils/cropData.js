/**
 * Shared agronomic reference data used by market, yield, fertilizer and
 * dashboard logic so every feature reasons about a crop the same way.
 */
const { getCandidateNames } = require("./cropCalendarHelper");

// Average yield per acre in tonnes (ICAR / state agriculture benchmarks)
const YIELD_TONS_PER_ACRE = {
  sugarcane: 38.0, banana: 20.0, potato: 10.0, tomato: 12.0, onion: 10.0,
  cabbage: 14.0, cauliflower: 12.0, watermelon: 15.0, grapes: 8.0, mango: 5.0,
  orange: 6.0, guava: 6.0, pineapple: 12.0, apple: 4.0, brinjal: 10.0,
  rice: 2.4, paddy: 2.4, wheat: 2.1, maize: 2.8, corn: 2.8, barley: 1.6,
  jowar: 1.2, sorghum: 1.2, bajra: 1.1, ragi: 1.0, cotton: 1.1, soybean: 1.2,
  soyabean: 1.2, groundnut: 1.0, peanut: 1.0, mustard: 0.9, chickpea: 0.9,
  gram: 0.9, chana: 0.9, tur: 0.8, arhar: 0.8, "pigeon pea": 0.8, moong: 0.6,
  urad: 0.6, masoor: 0.6, sunflower: 0.9, sesame: 0.5, chilli: 2.5, jute: 1.0,
  tea: 0.9, coffee: 0.4, rubber: 0.6,
};

// Ideal soil availability for each crop (kg/ha, pH)
const NUTRIENT_IDEALS = {
  wheat: { N: 120, P: 60, K: 40, pH: 6.5 }, rice: { N: 80, P: 40, K: 40, pH: 5.5 },
  paddy: { N: 80, P: 40, K: 40, pH: 5.5 }, maize: { N: 120, P: 60, K: 40, pH: 6.2 },
  corn: { N: 120, P: 60, K: 40, pH: 6.2 }, cotton: { N: 120, P: 60, K: 60, pH: 6.5 },
  sugarcane: { N: 150, P: 60, K: 90, pH: 6.5 }, soybean: { N: 30, P: 60, K: 40, pH: 6.5 },
  soyabean: { N: 30, P: 60, K: 40, pH: 6.5 }, tomato: { N: 100, P: 60, K: 60, pH: 6.5 },
  potato: { N: 120, P: 100, K: 120, pH: 5.5 }, onion: { N: 100, P: 50, K: 50, pH: 6.5 },
  barley: { N: 80, P: 40, K: 30, pH: 6.5 }, groundnut: { N: 25, P: 50, K: 40, pH: 6.0 },
  peanut: { N: 25, P: 50, K: 40, pH: 6.0 }, mustard: { N: 80, P: 40, K: 40, pH: 6.5 },
  jowar: { N: 80, P: 40, K: 40, pH: 6.5 }, sorghum: { N: 80, P: 40, K: 40, pH: 6.5 },
  bajra: { N: 80, P: 40, K: 40, pH: 6.5 }, ragi: { N: 60, P: 40, K: 30, pH: 6.5 },
  chickpea: { N: 25, P: 50, K: 30, pH: 6.5 }, gram: { N: 25, P: 50, K: 30, pH: 6.5 },
  chana: { N: 25, P: 50, K: 30, pH: 6.5 }, tur: { N: 25, P: 50, K: 30, pH: 6.5 },
  arhar: { N: 25, P: 50, K: 30, pH: 6.5 }, "pigeon pea": { N: 25, P: 50, K: 30, pH: 6.5 },
  moong: { N: 20, P: 40, K: 20, pH: 6.5 }, urad: { N: 20, P: 40, K: 20, pH: 6.5 },
  masoor: { N: 20, P: 40, K: 20, pH: 6.5 }, sesame: { N: 40, P: 30, K: 20, pH: 6.5 },
  sunflower: { N: 60, P: 60, K: 40, pH: 6.5 }, chilli: { N: 100, P: 50, K: 50, pH: 6.5 },
  brinjal: { N: 100, P: 50, K: 50, pH: 6.5 }, cabbage: { N: 120, P: 60, K: 60, pH: 6.5 },
  cauliflower: { N: 120, P: 60, K: 60, pH: 6.5 }, watermelon: { N: 80, P: 50, K: 50, pH: 6.5 },
  banana: { N: 200, P: 60, K: 200, pH: 6.5 }, mango: { N: 100, P: 50, K: 100, pH: 6.5 },
  grapes: { N: 100, P: 60, K: 120, pH: 6.5 }, apple: { N: 70, P: 35, K: 70, pH: 6.5 },
  orange: { N: 100, P: 40, K: 80, pH: 6.5 }, guava: { N: 80, P: 40, K: 80, pH: 6.5 },
  pineapple: { N: 100, P: 40, K: 100, pH: 5.5 }, jute: { N: 60, P: 30, K: 30, pH: 6.5 },
};
const DEFAULT_IDEAL = { N: 80, P: 40, K: 40, pH: 6.5 };

// MSP / typical modal price and cost of cultivation, ₹ per quintal.
// Used only when live mandi data is unavailable, and for profit estimates.
const PRICE_BENCHMARKS = {
  wheat: { price: 2425, cost: 1182 }, rice: { price: 2369, cost: 1579 },
  paddy: { price: 2369, cost: 1579 }, maize: { price: 2400, cost: 1508 },
  barley: { price: 1980, cost: 1239 }, jowar: { price: 3699, cost: 2466 },
  sorghum: { price: 3699, cost: 2466 }, bajra: { price: 2775, cost: 1703 },
  ragi: { price: 4886, cost: 3257 }, gram: { price: 5650, cost: 3527 },
  chana: { price: 5650, cost: 3527 }, chickpea: { price: 5650, cost: 3527 },
  tur: { price: 8000, cost: 4761 }, arhar: { price: 8000, cost: 4761 },
  moong: { price: 8768, cost: 5845 }, urad: { price: 7800, cost: 5007 },
  masoor: { price: 6700, cost: 3537 }, sugarcane: { price: 355, cost: 173 },
  cotton: { price: 7710, cost: 5140 }, jute: { price: 5650, cost: 3387 },
  groundnut: { price: 7263, cost: 4842 }, mustard: { price: 5950, cost: 3011 },
  soybean: { price: 5328, cost: 3552 }, soyabean: { price: 5328, cost: 3552 },
  sunflower: { price: 7721, cost: 5147 }, sesame: { price: 9846, cost: 6564 },
  potato: { price: 1500, cost: 900 }, onion: { price: 2000, cost: 1100 },
  tomato: { price: 1800, cost: 1000 }, brinjal: { price: 1800, cost: 1050 },
  cabbage: { price: 1200, cost: 700 }, cauliflower: { price: 1600, cost: 950 },
  mango: { price: 4200, cost: 2600 }, banana: { price: 2100, cost: 1300 },
  apple: { price: 7800, cost: 4900 }, orange: { price: 3400, cost: 2100 },
  grapes: { price: 5600, cost: 3400 }, pineapple: { price: 2800, cost: 1700 },
  guava: { price: 2300, cost: 1400 }, tea: { price: 16500, cost: 10800 },
  coffee: { price: 14200, cost: 9500 }, rubber: { price: 16800, cost: 11200 },
};

/**
 * Returns the first lower-case lookup key that exists in `table`
 * for a display name like "Jowar (Sorghum)" or "Tur (Arhar)".
 */
function resolveKey(cropName, table) {
  const candidates = getCandidateNames(cropName || "");
  for (const c of candidates) {
    const k = c.toLowerCase();
    if (table[k]) return k;
  }
  const lower = (cropName || "").toLowerCase();
  return Object.keys(table).find((k) => lower.includes(k)) || null;
}

const getYieldPerAcre = (cropName) => {
  const key = resolveKey(cropName, YIELD_TONS_PER_ACRE);
  return key ? YIELD_TONS_PER_ACRE[key] : 2.0;
};

const getNutrientIdeal = (cropName) => {
  const key = resolveKey(cropName, NUTRIENT_IDEALS);
  return key ? NUTRIENT_IDEALS[key] : DEFAULT_IDEAL;
};

const getPriceBenchmark = (cropName) => {
  const key = resolveKey(cropName, PRICE_BENCHMARKS);
  return key ? PRICE_BENCHMARKS[key] : null;
};

const toAcres = (area, unit) => {
  const n = Number(area) || 0;
  return unit === "Hectares" ? n * 2.471 : n;
};

module.exports = {
  YIELD_TONS_PER_ACRE,
  NUTRIENT_IDEALS,
  PRICE_BENCHMARKS,
  resolveKey,
  getYieldPerAcre,
  getNutrientIdeal,
  getPriceBenchmark,
  toAcres,
};
