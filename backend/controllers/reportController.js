const Crop = require("../models/Crop");
const { generateCropExplanation } = require("../services/geminiService");

// POST /api/reports/crop/:cropId/explain
// Body: a structured summary already shown in the app (crop, farmer,
// weather, yield, fertilizer, calendar, disease, market). The crop itself
// is always taken from the owned database record, never trusted from
// the client, and the Gemini key never leaves the server.
async function explainCropReport(req, res) {
  try {
    const userId = req.user && req.user.id;
    const crop = await Crop.findOne({ _id: req.params.cropId, user: userId });
    if (!crop) {
      return res.status(404).json({ message: "Crop not found" });
    }
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const summary = {
      crop: {
        cropName: crop.cropName,
        area: crop.area,
        unit: crop.unit,
        plantedDate: crop.plantedDate,
        soilType: crop.soilType,
        temperature: crop.temperature,
        nitrogen: crop.nitrogen,
        phosphorus: crop.phosphorus,
        potassium: crop.potassium,
        currentStage: crop.currentStage,
        status: crop.status,
        harvestedDate: crop.harvestedDate || null,
      },
      farmer: body.farmer || null,
      weather: body.weather || null,
      yield: body.yield || null,
      fertilizer: body.fertilizer || null,
      calendar: body.calendar || null,
      disease: Array.isArray(body.disease) ? body.disease.slice(0, 10) : [],
      market: body.market || null,
    };
    const { explanation, source } = await generateCropExplanation(summary);
    return res.json({ explanation, source, generatedAt: new Date().toISOString() });
  } catch (error) {
    console.error("Crop report explanation failed:", error);
    return res.status(500).json({ message: "Could not generate the crop report explanation" });
  }
}

module.exports = { explainCropReport };
