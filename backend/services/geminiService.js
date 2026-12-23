const axios = require("axios");

// Gemini is called from the backend only. The API key must live in
// backend/.env as GEMINI_API_KEY and must never be sent to the frontend.

function textOf(value) {
  if (value === null || value === undefined) return "Not available";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function safeNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

// Local, rule-based explanation used when Gemini is unavailable.
// It only restates the supplied numbers; it never pretends to be AI output.
function localExplanation(summary) {
  const crop = summary.crop || {};
  const cropName = crop.cropName || "this crop";
  const stage = crop.currentStage || "unknown stage";
  const area = crop.area ? `${crop.area} ${crop.unit || "Acres"}` : "unknown area";
  const calendar = summary.calendar || {};
  const completed = safeNumber(calendar.completed) || 0;
  const total = safeNumber(calendar.total) || 0;
  const progress = total > 0 ? Math.round((completed / total) * 100) : null;
  const yieldInfo = summary.yield || {};
  const yieldText =
    yieldInfo.yieldPerAcre || yieldInfo.totalYield
      ? `Predicted yield is ${textOf(yieldInfo.yieldPerAcre)} per acre${yieldInfo.totalYield ? `, about ${textOf(yieldInfo.totalYield)} in total` : ""}.`
      : "No yield prediction is available for this crop yet.";
  const weather = summary.weather || {};
  const weatherText = weather.summary
    ? `Weather note: ${weather.summary}.`
    : "Check the latest weather before irrigation or spraying.";
  const disease = Array.isArray(summary.disease) && summary.disease.length > 0
    ? `Recent disease scans (${summary.disease.length}) include ${summary.disease.slice(0, 3).map((d) => d.disease || d.name).filter(Boolean).join(", ")}. Inspect leaves regularly and act early if symptoms return.`
    : "No recent disease scans were found for this crop.";
  const nextSteps = [
    `Complete the next pending calendar task for ${cropName} on time, especially irrigation and pest checks.`,
    "Apply fertilizer only at the stage and dose shown in the fertilizer plan, and avoid over-applying nitrogen.",
    "Recheck weather before spraying, and do not spray on a windy or rainy day.",
  ];
  if (progress !== null) {
    nextSteps.unshift(`Calendar progress is ${progress}% (${completed} of ${total} tasks completed).`);
  }
  return {
    summary: `${cropName} is at the ${stage} stage on ${area}. ${yieldText} This explanation was generated locally from the crop record because the Gemini API key is not configured or Gemini is unavailable.`,
    yieldExplanation: yieldText,
    fertilizerExplanation:
      "Use the fertilizer plan in this report. It is based on the crop's stored nitrogen, phosphorus and potassium values and its current stage. If soil test values change, regenerate the report.",
    weatherRisk: weatherText,
    diseaseWatch: disease,
    nextSteps,
  };
}

function buildPrompt(summary) {
  return [
    "You are an agronomy assistant writing for an Indian farmer in simple, clear English.",
    "Explain the crop report below. Be practical and specific, but do not invent numbers that are not in the data.",
    "If a value is missing, say it is not available instead of guessing.",
    "Return ONLY a JSON object with exactly these fields:",
    "summary, yieldExplanation, fertilizerExplanation, weatherRisk, diseaseWatch, nextSteps.",
    "nextSteps must be an array of short action strings.",
    "Crop report data:",
    JSON.stringify(summary).slice(0, 12000),
  ].join("\n");
}

function parseGeminiText(rawText) {
  if (!rawText) return null;
  let text = rawText.trim();
  text = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "");
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start >= 0 && end > start) text = text.slice(start, end + 1);
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== "object") return null;
    return {
      summary: textOf(parsed.summary),
      yieldExplanation: textOf(parsed.yieldExplanation),
      fertilizerExplanation: textOf(parsed.fertilizerExplanation),
      weatherRisk: textOf(parsed.weatherRisk),
      diseaseWatch: textOf(parsed.diseaseWatch),
      nextSteps: Array.isArray(parsed.nextSteps)
        ? parsed.nextSteps.map((s) => String(s)).filter(Boolean).slice(0, 8)
        : [],
    };
  } catch (e) {
    return null;
  }
}

async function generateCropExplanation(summary) {
  const fallback = localExplanation(summary);
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return { explanation: fallback, source: "local" };
  }
  const model = process.env.GEMINI_CHAT_MODEL || process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  try {
    const response = await axios.post(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        contents: [{ parts: [{ text: buildPrompt(summary) }] }],
        generationConfig: { temperature: 0.4 },
      },
      {
        headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
        timeout: 30000,
      }
    );
    const parts = response.data?.candidates?.[0]?.content?.parts || [];
    const rawText = parts.map((p) => p.text || "").join("");
    const parsed = parseGeminiText(rawText);
    if (!parsed) {
      return { explanation: { ...fallback, summary: rawText ? rawText.slice(0, 2000) : fallback.summary }, source: "local" };
    }
    return { explanation: parsed, source: "gemini" };
  } catch (error) {
    console.error("Gemini explanation failed:", error?.response?.data?.error?.message || error.message);
    return { explanation: fallback, source: "local" };
  }
}

module.exports = { generateCropExplanation };
