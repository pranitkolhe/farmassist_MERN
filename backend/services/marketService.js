const axios = require("axios");

// "Variety-wise Daily Market Prices Data of Commodity" (Agmarknet). Field names are
// capitalised: State, District, Market, Commodity, Arrival_Date, Min/Max/Modal_Price.
const resourceUrl = () =>
  process.env.DATA_GOV_RESOURCE_URL ||
  "https://api.data.gov.in/resource/35985678-0d79-46b4-9ed6-6f13308a1d24";

// App crop name → Agmarknet commodity names to try, in order
const cropMap = {
  Wheat: ["Wheat"],
  Rice: ["Rice", "Paddy(Dhan)(Common)"],
  Maize: ["Maize"],
  Barley: ["Barley (Jau)"],
  "Jowar (Sorghum)": ["Jowar(Sorghum)"],
  "Bajra (Pearl Millet)": ["Bajra(Pearl Millet/Cumbu)"],
  "Ragi (Finger Millet)": ["Ragi (Finger Millet)"],
  "Gram (Chana)": ["Bengal Gram(Gram)(Whole)"],
  "Tur (Arhar)": ["Arhar (Tur/Red Gram)(Whole)"],
  Moong: ["Green Gram (Moong)(Whole)"],
  Urad: ["Black Gram (Urd Beans)(Whole)"],
  Masoor: ["Lentil (Masur)(Whole)"],
  Sugarcane: ["Sugarcane"],
  Cotton: ["Cotton"],
  Jute: ["Jute"],
  Groundnut: ["Groundnut"],
  Mustard: ["Mustard"],
  Soybean: ["Soyabean"],
  Sunflower: ["Sunflower"],
  "Sesame (Til)": ["Sesamum(Sesame,Gingelly,Til)"],
  Tea: ["Tea"],
  Coffee: ["Coffee"],
  Rubber: ["Rubber"],
  Potato: ["Potato"],
  Onion: ["Onion"],
  Tomato: ["Tomato"],
  Brinjal: ["Brinjal"],
  Cabbage: ["Cabbage"],
  Cauliflower: ["Cauliflower"],
  Mango: ["Mango"],
  Banana: ["Banana"],
  Apple: ["Apple"],
  Orange: ["Orange"],
  Grapes: ["Grapes"],
  Pineapple: ["Pineapple"],
  Guava: ["Guava"],
};

exports.cropMap = cropMap;
exports.getCropList = () => Object.keys(cropMap);

const cache = new Map();
const CACHE_MS = 30 * 60 * 1000;

// "18/10/2026" → Date
const parseDate = (s) => {
  const [d, m, y] = String(s || "").split("/").map(Number);
  return y ? new Date(Date.UTC(y, m - 1, d)) : null;
};

const normalise = (r) => ({
  state: r.State,
  district: r.District,
  market: String(r.Market || "").trim(),
  variety: r.Variety,
  date: parseDate(r.Arrival_Date),
  arrivalDate: r.Arrival_Date,
  min: Number(r.Min_Price),
  max: Number(r.Max_Price),
  modal: Number(r.Modal_Price),
});

async function query(commodity, state, limit) {
  const params = {
    "api-key": process.env.DATA_GOV_API_KEY,
    format: "json",
    limit,
    "filters[Commodity]": commodity,
    "sort[Arrival_Date]": "desc",
  };
  if (state) params["filters[State]"] = state;
  const { data } = await axios.get(resourceUrl(), { params, timeout: 25000 });
  return (data.records || []).map(normalise).filter((r) => r.date && r.modal > 0);
}

/**
 * Fetches the most recent mandi records for a crop, preferring the farmer's
 * state and falling back to all-India data. Results are cached for 30 minutes.
 * Returns { records, scope: "state" | "india", commodity } or null when unavailable.
 */
exports.getMarketRecords = async (crop, state) => {
  if (!process.env.DATA_GOV_API_KEY) return null;
  const key = `${crop}|${state || ""}`;
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value;

  const names = cropMap[crop] || [crop];
  let value = null;

  for (const commodity of names) {
    try {
      if (state) {
        const records = await query(commodity, state, 400);
        if (records.length >= 5) {
          value = { records, scope: "state", commodity };
          break;
        }
      }
      const records = await query(commodity, null, 400);
      if (records.length) {
        value = { records, scope: "india", commodity };
        break;
      }
    } catch (error) {
      console.warn(`Market API error for ${commodity}:`, error.message);
    }
  }

  cache.set(key, { value, expires: Date.now() + (value ? CACHE_MS : 5 * 60 * 1000) });
  return value;
};
