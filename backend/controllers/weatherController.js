const axios = require("axios");
const Crop = require("../models/Crop");
const Profile = require("../models/Profile");

const FORECAST_URL = process.env.WEATHER_API_URL || "https://api.open-meteo.com/v1/forecast";
const GEOCODE_URL = "https://geocoding-api.open-meteo.com/v1/search";
const REVERSE_URL = "https://nominatim.openstreetmap.org/reverse";

// Small in-memory caches so repeated page loads don't hammer free APIs
const cache = new Map();
const cached = async (key, ttlMs, fn) => {
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value;
  const value = await fn();
  cache.set(key, { value, expires: Date.now() + ttlMs });
  if (cache.size > 500) cache.delete(cache.keys().next().value);
  return value;
};

async function reverseGeocode(lat, lon) {
  return cached(`rev:${lat.toFixed(2)},${lon.toFixed(2)}`, 24 * 3600e3, async () => {
    try {
      const { data } = await axios.get(REVERSE_URL, {
        params: { lat, lon, format: "json", zoom: 10, "accept-language": "en" },
        headers: { "User-Agent": "FarmAssist/1.0 (farm advisory app)" },
        timeout: 6000,
      });
      const a = data?.address || {};
      const place = a.city || a.town || a.village || a.county || a.state_district || a.suburb;
      return [place, a.state].filter(Boolean).join(", ") || null;
    } catch {
      return null;
    }
  });
}

async function geocodeName(name) {
  return cached(`geo:${name.toLowerCase()}`, 24 * 3600e3, async () => {
    const { data } = await axios.get(GEOCODE_URL, {
      params: { name, count: 8, language: "en", countryCode: "IN" },
      timeout: 6000,
    });
    return (data?.results || []).map((r) => ({
      name: r.name,
      district: r.admin2 || r.name,
      state: r.admin1 || "",
      lat: r.latitude,
      lon: r.longitude,
      label: [r.name, r.admin1].filter(Boolean).join(", "),
    }));
  });
}

// GET /api/weather/search?q=Nashik
exports.searchLocations = async (req, res) => {
  const q = String(req.query.q || "").trim();
  if (q.length < 2) return res.json([]);
  try {
    res.json(await geocodeName(q));
  } catch (err) {
    res.status(502).json({ message: "Location search is unavailable right now" });
  }
};

// GET /api/weather?latitude=..&longitude=..   (or no coords → user's profile district)
exports.getWeather = async (req, res) => {
  try {
    let lat = parseFloat(req.query.latitude);
    let lon = parseFloat(req.query.longitude);
    let locationName = null;
    let locationSource = "gps";

    let profile = null;
    if (req.user?.id) {
      profile = await Profile.findOne({ user: req.user.id }).select("district state");
    }

    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      // No coordinates: resolve the farmer's registered district
      const query = profile?.district || "Pune";
      const matches = await geocodeName(query).catch(() => []);
      const best =
        matches.find((m) => profile?.state && m.state.toLowerCase() === profile.state.toLowerCase()) ||
        matches[0];
      if (!best) {
        return res.status(404).json({ message: `Could not locate "${query}". Choose a location manually.` });
      }
      lat = best.lat;
      lon = best.lon;
      locationName = best.label;
      locationSource = "profile";
    }

    const forecast = await cached(`wx:${lat.toFixed(2)},${lon.toFixed(2)}`, 10 * 60e3, async () => {
      const { data } = await axios.get(FORECAST_URL, {
        params: {
          latitude: lat,
          longitude: lon,
          current: "temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m,precipitation",
          daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,wind_speed_10m_max,sunrise,sunset,uv_index_max",
          forecast_days: 7,
          timezone: "auto",
        },
        timeout: 8000,
      });
      return data;
    });

    if (!locationName) locationName = await reverseGeocode(lat, lon);

    const c = forecast.current || {};
    const d = forecast.daily || {};
    const current = {
      time: c.time,
      temperature: c.temperature_2m,
      apparentTemperature: c.apparent_temperature,
      humidity: c.relative_humidity_2m,
      windspeed: c.wind_speed_10m,
      weathercode: c.weather_code,
      precipitation: c.precipitation,
      // legacy keys kept for older clients
      relative_humidity_2m: c.relative_humidity_2m,
      windspeed_10m: c.wind_speed_10m,
    };
    const daily = {
      time: d.time || [],
      weathercode: d.weather_code || [],
      temperature_2m_max: d.temperature_2m_max || [],
      temperature_2m_min: d.temperature_2m_min || [],
      precipitation_probability_max: (d.precipitation_probability_max || []).map((v) => v ?? 0),
      precipitation_sum: d.precipitation_sum || [],
      windspeed_10m_max: d.wind_speed_10m_max || [],
      sunrise: d.sunrise || [],
      sunset: d.sunset || [],
      uv_index_max: d.uv_index_max || [],
    };

    let crops = [];
    if (req.user?.id) {
      crops = await Crop.find({ user: req.user.id, status: "Active" }).select("cropName currentStage");
    }

    res.json({
      location: locationName || `${lat.toFixed(2)}, ${lon.toFixed(2)}`,
      locationSource,
      coords: { lat, lon },
      fetchedAt: new Date().toISOString(),
      current,
      daily,
      alerts: generateAlerts(current, daily),
      advice: generateAdvice(current, daily, crops),
    });
  } catch (error) {
    console.warn("Weather fetch failed:", error.message);
    res.status(503).json({ message: "Live weather is unavailable right now. Please try again shortly." });
  }
};

function generateAlerts(current, daily) {
  const alerts = [];
  const rain = daily.precipitation_probability_max;
  const rainSum = daily.precipitation_sum;
  const wind = daily.windspeed_10m_max;
  const tmax = daily.temperature_2m_max;
  const tmin = daily.temperature_2m_min;
  const dayName = (i) =>
    i === 0 ? "today" : i === 1 ? "tomorrow" : new Date(daily.time[i]).toLocaleDateString("en-IN", { weekday: "long" });

  const heavyIdx = rain.findIndex((p, i) => i < 3 && (p >= 70 || (rainSum[i] ?? 0) >= 20));
  if (heavyIdx >= 0) {
    alerts.push({
      type: "warning",
      title: `Heavy rain likely ${dayName(heavyIdx)}`,
      description: `${rain[heavyIdx]}% chance of rain${rainSum[heavyIdx] ? ` (~${rainSum[heavyIdx]} mm)` : ""}. Clear field drainage and postpone fertilizer or pesticide application.`,
    });
  } else {
    const modIdx = rain.findIndex((p, i) => i < 3 && p >= 40);
    if (modIdx >= 0) {
      alerts.push({
        type: "advisory",
        title: `Showers possible ${dayName(modIdx)}`,
        description: `${rain[modIdx]}% chance of rain. Plan spraying and irrigation around it.`,
      });
    }
  }

  const windIdx = wind.findIndex((w, i) => i < 3 && w > 25);
  if (windIdx >= 0) {
    alerts.push({
      type: "warning",
      title: `Strong winds ${dayName(windIdx)} (${Math.round(wind[windIdx])} km/h)`,
      description: "High spray drift risk. Avoid pesticide/herbicide application and stake tall crops.",
    });
  }

  const heatIdx = tmax.findIndex((t, i) => i < 3 && t >= 38);
  if (heatIdx >= 0) {
    alerts.push({
      type: "warning",
      title: `Heat stress ${dayName(heatIdx)} (${Math.round(tmax[heatIdx])}°C)`,
      description: "Irrigate in the early morning or evening and mulch to reduce moisture loss.",
    });
  }

  const coldIdx = tmin.findIndex((t, i) => i < 3 && t <= 6);
  if (coldIdx >= 0) {
    alerts.push({
      type: "warning",
      title: `Frost risk ${dayName(coldIdx)} (${Math.round(tmin[coldIdx])}°C)`,
      description: "Light irrigation in the evening helps protect sensitive crops from frost injury.",
    });
  }

  if ((current.humidity ?? 0) >= 85 && (current.temperature ?? 0) >= 20) {
    alerts.push({
      type: "advisory",
      title: `High humidity (${current.humidity}%)`,
      description: "Conditions favour fungal diseases. Scout lower leaves for blight, mildew and leaf spot.",
    });
  }

  return alerts;
}

const STAGE_TIPS = {
  Sowing: "keep the seedbed moist for even germination",
  Germination: "avoid waterlogging; light, frequent irrigation works best",
  Vegetative: "this is the main window for nitrogen top-dressing and weeding",
  Flowering: "avoid moisture stress — flowering is the most water-sensitive stage",
  Maturation: "reduce irrigation and plan harvest for a dry spell",
};

function generateAdvice(current, daily, crops) {
  const advice = [];
  const rainToday = daily.precipitation_probability_max[0] ?? 0;
  const rain3 = Math.max(...daily.precipitation_probability_max.slice(0, 3), 0);
  const windToday = daily.windspeed_10m_max[0] ?? current.windspeed ?? 0;
  const tmax = daily.temperature_2m_max[0] ?? current.temperature;

  if (rain3 >= 60) {
    advice.push({ category: "Irrigation", text: `Rain is likely in the next 3 days (up to ${rain3}%). Hold irrigation to save water and avoid waterlogging.` });
  } else if (rainToday < 30) {
    advice.push({ category: "Irrigation", text: "Dry conditions — irrigate in the early morning to reduce evaporation losses." });
  }

  if (windToday < 15 && rainToday < 30) {
    advice.push({ category: "Spraying", text: `Good spraying window: wind ${Math.round(windToday)} km/h and low rain chance. Spray before 10 AM or after 4 PM.` });
  } else {
    advice.push({ category: "Spraying", text: `Not ideal for spraying (wind ${Math.round(windToday)} km/h, rain ${rainToday}%). Wait for a calm, dry spell.` });
  }

  if (tmax >= 35) {
    advice.push({ category: "Heat", text: `Daytime high of ${Math.round(tmax)}°C. Mulch crop rows and avoid field work in the afternoon.` });
  }

  if (rain3 < 20) {
    advice.push({ category: "Harvest", text: "Dry days ahead — a good time for harvesting, threshing and sun-drying produce." });
  }

  for (const crop of crops.slice(0, 4)) {
    const tip = STAGE_TIPS[crop.currentStage];
    if (tip) {
      advice.push({ category: crop.cropName, text: `${crop.cropName} (${crop.currentStage}): ${tip}${rain3 >= 60 && crop.currentStage === "Vegetative" ? ", but delay top-dressing until after the rain" : ""}.` });
    }
  }

  return advice;
}
