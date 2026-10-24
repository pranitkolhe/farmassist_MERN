/**
 * Comprehensive Crop Calendar Presets and Alias Resolution Helper
 * Provides seamless calendar matching for all crops including vernacular Indian names,
 * parenthetical names (e.g. "Jowar (Sorghum)"), and dynamic agronomic fallbacks.
 */

// Escape characters that have special meaning in RegExp
function escapeRegex(text) {
  return text.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, "\\$&");
}

// Master Crop Aliases Dictionary
const CROP_ALIASES = {
  // Sorghum / Jowar
  jowar: "Sorghum",
  "jowar (sorghum)": "Sorghum",
  "jowar(sorghum)": "Sorghum",
  "sorghum (jowar)": "Sorghum",
  sorghum: "Sorghum",
  "great millet": "Sorghum",
  jowari: "Sorghum",

  // Bajra / Pearl Millet
  bajra: "Bajra",
  "bajra (pearl millet)": "Bajra",
  "bajra(pearl millet)": "Bajra",
  "pearl millet": "Bajra",
  "pearl millet (bajra)": "Bajra",
  sajje: "Bajra",

  // Ragi / Finger Millet
  ragi: "Ragi",
  "ragi (finger millet)": "Ragi",
  "ragi(finger millet)": "Ragi",
  "finger millet": "Ragi",
  nachni: "Ragi",

  // Gram / Chickpea / Chana
  gram: "Chickpea",
  chana: "Chickpea",
  "gram (chana)": "Chickpea",
  "chana (gram)": "Chickpea",
  "bengal gram": "Chickpea",
  chickpea: "Chickpea",
  harbara: "Chickpea",

  // Tur / Arhar / Pigeon Pea
  tur: "Pigeon Pea",
  arhar: "Pigeon Pea",
  "tur (arhar)": "Pigeon Pea",
  "arhar (tur)": "Pigeon Pea",
  "pigeon pea": "Pigeon Pea",
  "red gram": "Pigeon Pea",
  toor: "Pigeon Pea",

  // Sesame / Til
  til: "Sesame",
  sesame: "Sesame",
  "sesame (til)": "Sesame",
  sesamum: "Sesame",

  // Rice / Paddy
  rice: "Rice",
  paddy: "Rice",
  dhan: "Rice",

  // Wheat
  wheat: "Wheat",
  gehun: "Wheat",

  // Maize / Corn
  maize: "Maize",
  corn: "Maize",
  makka: "Maize",

  // Barley
  barley: "Barley",
  jau: "Barley",

  // Moong / Green Gram
  moong: "Moong",
  mung: "Moong",
  "green gram": "Moong",
  "moong dal": "Moong",

  // Urad / Black Gram
  urad: "Urad",
  "black gram": "Urad",
  "urad dal": "Urad",

  // Masoor / Red Lentil
  masoor: "Masoor",
  lentil: "Masoor",
  "red lentil": "Masoor",

  // Sugarcane
  sugarcane: "Sugarcane",
  ganna: "Sugarcane",

  // Cotton
  cotton: "Cotton",
  kapas: "Cotton",

  // Groundnut / Peanut
  groundnut: "Groundnut",
  peanut: "Groundnut",
  mungfali: "Groundnut",

  // Soybean
  soybean: "Soybean",
  soya: "Soybean",
  soyabean: "Soybean",

  // Mustard
  mustard: "Mustard",
  sarson: "Mustard",
  rai: "Mustard",

  // Vegetables & Fruits
  potato: "Potato",
  aloo: "Potato",
  onion: "Onion",
  pyaz: "Onion",
  kanda: "Onion",
  tomato: "Tomato",
  tamatar: "Tomato",
  brinjal: "Brinjal",
  eggplant: "Brinjal",
  baingan: "Brinjal",
  cabbage: "Cabbage",
  cauliflower: "Cauliflower",
  mango: "Mango",
  banana: "Banana",
  apple: "Apple",
  orange: "Orange",
  grapes: "Grapes",
  pineapple: "Pineapple",
  guava: "Guava",
  chilli: "Chilli",
  "green chilli": "Chilli",
  chili: "Chilli",
  garlic: "Garlic",
  ginger: "Ginger",
  watermelon: "Watermelon",
  cucumber: "Cucumber",
  papaya: "Papaya",
  spinach: "Spinach",
};

// Curated Master Agricultural Calendar Library
const CURATED_CROP_CALENDARS = [
  // 🌾 Cereals
  {
    cropName: "Rice",
    season: "Kharif",
    sowingPeriod: "Jun-Jul",
    irrigationFrequencyDays: 15,
    pestCheckAfterDays: 25,
    harvestAfterDays: 125,
    fertilizerSchedule: [
      { stage: "Basal", daysAfterSowing: 0 },
      { stage: "Tillering", daysAfterSowing: 25 },
      { stage: "Panicle Initiation", daysAfterSowing: 45 },
    ],
  },
  {
    cropName: "Wheat",
    season: "Rabi",
    sowingPeriod: "Nov-Dec",
    irrigationFrequencyDays: 22,
    pestCheckAfterDays: 30,
    harvestAfterDays: 130,
    fertilizerSchedule: [
      { stage: "Basal", daysAfterSowing: 0 },
      { stage: "CRI (Crown Root Initiation)", daysAfterSowing: 21 },
      { stage: "Late Jointing / Booting", daysAfterSowing: 45 },
    ],
  },
  {
    cropName: "Maize",
    season: "Kharif",
    sowingPeriod: "Jun-Jul",
    irrigationFrequencyDays: 12,
    pestCheckAfterDays: 20,
    harvestAfterDays: 95,
    fertilizerSchedule: [
      { stage: "Basal", daysAfterSowing: 0 },
      { stage: "Knee High", daysAfterSowing: 20 },
      { stage: "Tasseling", daysAfterSowing: 45 },
    ],
  },
  {
    cropName: "Barley",
    season: "Rabi",
    sowingPeriod: "Nov-Dec",
    irrigationFrequencyDays: 20,
    pestCheckAfterDays: 30,
    harvestAfterDays: 120,
    fertilizerSchedule: [
      { stage: "Basal", daysAfterSowing: 0 },
      { stage: "Tillering", daysAfterSowing: 30 },
    ],
  },
  {
    cropName: "Sorghum",
    season: "Kharif",
    sowingPeriod: "Jun-Jul",
    irrigationFrequencyDays: 18,
    pestCheckAfterDays: 25,
    harvestAfterDays: 105,
    fertilizerSchedule: [
      { stage: "Basal", daysAfterSowing: 0 },
      { stage: "Vegetative / Knee High", daysAfterSowing: 25 },
      { stage: "Flag Leaf Emergence", daysAfterSowing: 45 },
    ],
  },
  {
    cropName: "Bajra",
    season: "Kharif",
    sowingPeriod: "Jun-Jul",
    irrigationFrequencyDays: 15,
    pestCheckAfterDays: 20,
    harvestAfterDays: 95,
    fertilizerSchedule: [
      { stage: "Basal", daysAfterSowing: 0 },
      { stage: "Tillering", daysAfterSowing: 25 },
    ],
  },
  {
    cropName: "Ragi",
    season: "Kharif",
    sowingPeriod: "Jun-Jul",
    irrigationFrequencyDays: 15,
    pestCheckAfterDays: 25,
    harvestAfterDays: 110,
    fertilizerSchedule: [
      { stage: "Basal", daysAfterSowing: 0 },
      { stage: "Tillering", daysAfterSowing: 25 },
    ],
  },

  // 🌱 Pulses
  {
    cropName: "Chickpea",
    season: "Rabi",
    sowingPeriod: "Oct-Nov",
    irrigationFrequencyDays: 25,
    pestCheckAfterDays: 30,
    harvestAfterDays: 115,
    fertilizerSchedule: [
      { stage: "Basal", daysAfterSowing: 0 },
      { stage: "Branching / Pre-Flowering", daysAfterSowing: 35 },
    ],
  },
  {
    cropName: "Pigeon Pea",
    season: "Kharif",
    sowingPeriod: "Jun-Jul",
    irrigationFrequencyDays: 20,
    pestCheckAfterDays: 35,
    harvestAfterDays: 180,
    fertilizerSchedule: [
      { stage: "Basal", daysAfterSowing: 0 },
      { stage: "Vegetative", daysAfterSowing: 30 },
      { stage: "Pod Development", daysAfterSowing: 90 },
    ],
  },
  {
    cropName: "Moong",
    season: "Kharif",
    sowingPeriod: "Jun-Jul",
    irrigationFrequencyDays: 15,
    pestCheckAfterDays: 20,
    harvestAfterDays: 70,
    fertilizerSchedule: [
      { stage: "Basal", daysAfterSowing: 0 },
      { stage: "Flowering", daysAfterSowing: 25 },
    ],
  },
  {
    cropName: "Urad",
    season: "Kharif",
    sowingPeriod: "Jun-Jul",
    irrigationFrequencyDays: 15,
    pestCheckAfterDays: 20,
    harvestAfterDays: 80,
    fertilizerSchedule: [
      { stage: "Basal", daysAfterSowing: 0 },
      { stage: "Flowering", daysAfterSowing: 30 },
    ],
  },
  {
    cropName: "Masoor",
    season: "Rabi",
    sowingPeriod: "Oct-Nov",
    irrigationFrequencyDays: 20,
    pestCheckAfterDays: 25,
    harvestAfterDays: 110,
    fertilizerSchedule: [{ stage: "Basal", daysAfterSowing: 0 }],
  },

  // 🌿 Commercial & Cash Crops
  {
    cropName: "Sugarcane",
    season: "Annual",
    sowingPeriod: "Jan-Mar",
    irrigationFrequencyDays: 10,
    pestCheckAfterDays: 30,
    harvestAfterDays: 300,
    fertilizerSchedule: [
      { stage: "Basal", daysAfterSowing: 0 },
      { stage: "Tillering", daysAfterSowing: 45 },
      { stage: "Grand Growth", daysAfterSowing: 90 },
    ],
  },
  {
    cropName: "Cotton",
    season: "Kharif",
    sowingPeriod: "Apr-May",
    irrigationFrequencyDays: 12,
    pestCheckAfterDays: 30,
    harvestAfterDays: 170,
    fertilizerSchedule: [
      { stage: "Basal", daysAfterSowing: 0 },
      { stage: "Square Formation", daysAfterSowing: 30 },
      { stage: "Boll Development", daysAfterSowing: 60 },
    ],
  },
  {
    cropName: "Jute",
    season: "Kharif",
    sowingPeriod: "Mar-Apr",
    irrigationFrequencyDays: 12,
    pestCheckAfterDays: 25,
    harvestAfterDays: 120,
    fertilizerSchedule: [
      { stage: "Basal", daysAfterSowing: 0 },
      { stage: "Vegetative", daysAfterSowing: 30 },
    ],
  },

  // 🌻 Oilseeds
  {
    cropName: "Groundnut",
    season: "Kharif",
    sowingPeriod: "Jun-Jul",
    irrigationFrequencyDays: 14,
    pestCheckAfterDays: 25,
    harvestAfterDays: 110,
    fertilizerSchedule: [
      { stage: "Basal", daysAfterSowing: 0 },
      { stage: "Pegging / Flowering", daysAfterSowing: 30 },
    ],
  },
  {
    cropName: "Mustard",
    season: "Rabi",
    sowingPeriod: "Oct-Nov",
    irrigationFrequencyDays: 20,
    pestCheckAfterDays: 30,
    harvestAfterDays: 110,
    fertilizerSchedule: [
      { stage: "Basal", daysAfterSowing: 0 },
      { stage: "Rosette / Branching", daysAfterSowing: 30 },
    ],
  },
  {
    cropName: "Soybean",
    season: "Kharif",
    sowingPeriod: "Jun-Jul",
    irrigationFrequencyDays: 18,
    pestCheckAfterDays: 25,
    harvestAfterDays: 105,
    fertilizerSchedule: [
      { stage: "Basal", daysAfterSowing: 0 },
      { stage: "Pod Initiation", daysAfterSowing: 45 },
    ],
  },
  {
    cropName: "Sunflower",
    season: "Kharif",
    sowingPeriod: "Jun-Jul",
    irrigationFrequencyDays: 12,
    pestCheckAfterDays: 20,
    harvestAfterDays: 95,
    fertilizerSchedule: [
      { stage: "Basal", daysAfterSowing: 0 },
      { stage: "Head Formation", daysAfterSowing: 35 },
    ],
  },
  {
    cropName: "Sesame",
    season: "Kharif",
    sowingPeriod: "Jun-Jul",
    irrigationFrequencyDays: 15,
    pestCheckAfterDays: 20,
    harvestAfterDays: 90,
    fertilizerSchedule: [
      { stage: "Basal", daysAfterSowing: 0 },
      { stage: "Flowering", daysAfterSowing: 30 },
    ],
  },

  // 🥦 Vegetables
  {
    cropName: "Potato",
    season: "Rabi",
    sowingPeriod: "Oct-Nov",
    irrigationFrequencyDays: 10,
    pestCheckAfterDays: 20,
    harvestAfterDays: 90,
    fertilizerSchedule: [
      { stage: "Basal", daysAfterSowing: 0 },
      { stage: "Earthing Up", daysAfterSowing: 30 },
    ],
  },
  {
    cropName: "Onion",
    season: "Rabi",
    sowingPeriod: "Oct-Nov",
    irrigationFrequencyDays: 10,
    pestCheckAfterDays: 20,
    harvestAfterDays: 120,
    fertilizerSchedule: [
      { stage: "Basal", daysAfterSowing: 0 },
      { stage: "Bulb Enlargement", daysAfterSowing: 45 },
    ],
  },
  {
    cropName: "Tomato",
    season: "All-Season",
    sowingPeriod: "Year Round",
    irrigationFrequencyDays: 7,
    pestCheckAfterDays: 15,
    harvestAfterDays: 85,
    fertilizerSchedule: [
      { stage: "Basal", daysAfterSowing: 0 },
      { stage: "Vegetative Boost", daysAfterSowing: 20 },
      { stage: "Fruit Setting", daysAfterSowing: 45 },
    ],
  },
  {
    cropName: "Brinjal",
    season: "All-Season",
    sowingPeriod: "Year Round",
    irrigationFrequencyDays: 7,
    pestCheckAfterDays: 15,
    harvestAfterDays: 90,
    fertilizerSchedule: [
      { stage: "Basal", daysAfterSowing: 0 },
      { stage: "Flowering", daysAfterSowing: 30 },
    ],
  },
  {
    cropName: "Chilli",
    season: "All-Season",
    sowingPeriod: "Year Round",
    irrigationFrequencyDays: 8,
    pestCheckAfterDays: 15,
    harvestAfterDays: 95,
    fertilizerSchedule: [
      { stage: "Basal", daysAfterSowing: 0 },
      { stage: "Flowering & Fruit Set", daysAfterSowing: 35 },
    ],
  },
  {
    cropName: "Cabbage",
    season: "Rabi",
    sowingPeriod: "Oct-Nov",
    irrigationFrequencyDays: 8,
    pestCheckAfterDays: 15,
    harvestAfterDays: 85,
    fertilizerSchedule: [
      { stage: "Basal", daysAfterSowing: 0 },
      { stage: "Head Formation", daysAfterSowing: 30 },
    ],
  },
  {
    cropName: "Cauliflower",
    season: "Rabi",
    sowingPeriod: "Oct-Nov",
    irrigationFrequencyDays: 8,
    pestCheckAfterDays: 15,
    harvestAfterDays: 90,
    fertilizerSchedule: [
      { stage: "Basal", daysAfterSowing: 0 },
      { stage: "Curd Initiation", daysAfterSowing: 35 },
    ],
  },

  // 🍎 Fruits & Plantation
  {
    cropName: "Mango",
    season: "Perennial",
    sowingPeriod: "Jun-Jul",
    irrigationFrequencyDays: 10,
    pestCheckAfterDays: 30,
    harvestAfterDays: 1460,
    fertilizerSchedule: [{ stage: "Pre-Flowering", daysAfterSowing: 300 }],
  },
  {
    cropName: "Banana",
    season: "All-Season",
    sowingPeriod: "Year Round",
    irrigationFrequencyDays: 7,
    pestCheckAfterDays: 20,
    harvestAfterDays: 300,
    fertilizerSchedule: [
      { stage: "Basal", daysAfterSowing: 0 },
      { stage: "Shooting / Bunching", daysAfterSowing: 120 },
    ],
  },
  {
    cropName: "Grapes",
    season: "Rabi",
    sowingPeriod: "Dec-Jan",
    irrigationFrequencyDays: 7,
    pestCheckAfterDays: 15,
    harvestAfterDays: 365,
    fertilizerSchedule: [
      { stage: "Pruning", daysAfterSowing: 0 },
      { stage: "Berry Development", daysAfterSowing: 60 },
    ],
  },
  {
    cropName: "Orange",
    season: "All-Season",
    sowingPeriod: "Jul-Aug",
    irrigationFrequencyDays: 10,
    pestCheckAfterDays: 25,
    harvestAfterDays: 1095,
    fertilizerSchedule: [{ stage: "Pre-Flowering", daysAfterSowing: 200 }],
  },
  {
    cropName: "Papaya",
    season: "All-Season",
    sowingPeriod: "Feb-Jun",
    irrigationFrequencyDays: 8,
    pestCheckAfterDays: 20,
    harvestAfterDays: 270,
    fertilizerSchedule: [
      { stage: "Basal", daysAfterSowing: 0 },
      { stage: "Flowering", daysAfterSowing: 60 },
    ],
  },
  {
    cropName: "Watermelon",
    season: "Zaid",
    sowingPeriod: "Jan-Mar",
    irrigationFrequencyDays: 6,
    pestCheckAfterDays: 15,
    harvestAfterDays: 85,
    fertilizerSchedule: [
      { stage: "Basal", daysAfterSowing: 0 },
      { stage: "Vine Run & Fruit Set", daysAfterSowing: 30 },
    ],
  },
];

/**
 * Extracts candidate crop names from a given raw input string.
 * Example: "Jowar (Sorghum)" -> ["Jowar (Sorghum)", "Sorghum", "Jowar"]
 */
function getCandidateNames(rawName) {
  if (!rawName || typeof rawName !== "string") return [];
  const clean = rawName.trim();
  const candidates = new Set([clean]);

  // Check alias dictionary for exact clean string
  const cleanLower = clean.toLowerCase();
  if (CROP_ALIASES[cleanLower]) {
    candidates.add(CROP_ALIASES[cleanLower]);
  }

  // Handle parenthesized strings: e.g. "Jowar (Sorghum)" or "Gram (Chana)"
  const parenMatch = clean.match(/^([^()]+)\s*\(([^()]+)\)/);
  if (parenMatch) {
    const mainPart = parenMatch[1].trim();
    const subPart = parenMatch[2].trim();

    candidates.add(mainPart);
    candidates.add(subPart);

    if (CROP_ALIASES[mainPart.toLowerCase()]) {
      candidates.add(CROP_ALIASES[mainPart.toLowerCase()]);
    }
    if (CROP_ALIASES[subPart.toLowerCase()]) {
      candidates.add(CROP_ALIASES[subPart.toLowerCase()]);
    }
  }

  return Array.from(candidates);
}

/**
 * Generates a realistic, agronomically sound dynamic calendar for any crop
 * that is not currently in the database or curated list.
 */
function generateDynamicCalendar(cropName) {
  const displayTitle = (cropName || "Crop").trim();
  return {
    cropName: displayTitle,
    season: "General / Multi-Season",
    sowingPeriod: "Optimal Agro Window",
    irrigationFrequencyDays: 12,
    pestCheckAfterDays: 20,
    harvestAfterDays: 105,
    fertilizerSchedule: [
      { stage: "Basal Nutrition (At Sowing)", daysAfterSowing: 0 },
      { stage: "Vegetative Growth Boost", daysAfterSowing: 25 },
      { stage: "Flowering & Fruit / Pod Setting", daysAfterSowing: 50 },
      { stage: "Maturation & Grain Filling", daysAfterSowing: 75 },
    ],
  };
}

/**
 * Finds in the in-memory curated library based on candidate names.
 */
function findCuratedPreset(candidateNames) {
  for (const candidate of candidateNames) {
    const cLower = candidate.toLowerCase();
    const match = CURATED_CROP_CALENDARS.find(
      (c) => c.cropName.toLowerCase() === cLower,
    );
    if (match) return match;
  }
  return null;
}

module.exports = {
  escapeRegex,
  CROP_ALIASES,
  CURATED_CROP_CALENDARS,
  getCandidateNames,
  generateDynamicCalendar,
  findCuratedPreset,
};
