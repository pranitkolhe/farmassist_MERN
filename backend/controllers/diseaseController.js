const fetch = require("node-fetch");
const fs = require("fs");
const FormData = require("form-data");
const DiseaseScan = require("../models/DiseaseScan");

const ML_SERVICE_URL = process.env.DISEASE_ML_URL || "http://127.0.0.1:8000";

exports.detectDisease = async (req, res) => {
  try {
    // ── Validate upload ──────────────────────────────────────────
    if (!req.file) {
      return res.status(400).json({ error: "No image uploaded. Send image as multipart/form-data with key 'image'" });
    }

    const allowedTypes = ["image/jpeg", "image/png", "image/webp", "image/jpg"];
    if (!allowedTypes.includes(req.file.mimetype)) {
      fs.unlink(req.file.path, () => {});
      return res.status(400).json({ error: "Invalid file type. Only JPEG, PNG and WebP images are accepted." });
    }

    const maxSize = 15 * 1024 * 1024; // 15MB
    if (req.file.size > maxSize) {
      fs.unlink(req.file.path, () => {});
      return res.status(400).json({ error: "Image too large. Maximum size is 15MB." });
    }

    // ── Forward to Python ML service ─────────────────────────────
    const formData = new FormData();
    formData.append("file", fs.createReadStream(req.file.path), {
      filename: req.file.originalname || "image.jpg",
      contentType: req.file.mimetype,
    });

    const mlResponse = await fetch(`${ML_SERVICE_URL}/api/disease/detect`, {
      method: "POST",
      body: formData,
      headers: formData.getHeaders(),
      timeout: 15000,
    });

    // ── Cleanup uploaded file ─────────────────────────────────────
    fs.unlink(req.file.path, (err) => {
      if (err) console.error("Failed to delete temp file:", err);
    });

    if (!mlResponse.ok) {
      const errText = await mlResponse.text();
      console.error("ML service error:", errText);
      let message = "Disease detection service returned an error";
      try { message = JSON.parse(errText).error || message; } catch {}
      return res.status(mlResponse.status === 400 ? 400 : 502).json({ error: message, message });
    }

    const result = await mlResponse.json();

    // Keep a per-user scan history (only the diagnosis, not the image)
    if (req.user?.id && result?.disease) {
      const confidence = Number(result.confidence);
      DiseaseScan.create({
        user: req.user.id,
        disease: result.disease,
        crop: result.crop,
        severity: result.severity,
        confidence: Number.isFinite(confidence) ? confidence : undefined,
        healthy: /healthy/i.test(result.disease),
      }).catch((err) => console.warn("Could not save disease scan:", err.message));
    }

    return res.json(result);

  } catch (error) {
    // Cleanup on error
    if (req.file?.path) {
      fs.unlink(req.file.path, () => {});
    }

    if (error.code === "ECONNREFUSED" || error.type === "request-timeout") {
      console.error("Disease ML service unreachable at", ML_SERVICE_URL);
      const message = "The disease detection service is not running. Start it with: cd backend/ml/diseaseDetection && python app.py";
      return res.status(503).json({ error: message, message });
    }

    console.error("Disease detection error:", error);
    return res.status(500).json({ error: "Detection failed", detail: error.message });
  }
};


// GET /api/disease/history — latest scans for the logged-in farmer
exports.getHistory = async (req, res) => {
  try {
    const scans = await DiseaseScan.find({ user: req.user.id }).sort({ createdAt: -1 }).limit(20);
    res.json(scans);
  } catch (error) {
    res.status(500).json({ message: "Could not load scan history" });
  }
};
