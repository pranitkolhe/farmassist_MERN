const express = require("express");
const multer = require("multer");
const path = require("path");

const router = express.Router();

const diseaseController = require("../controllers/diseaseController");
const auth = require("../middleware/authMiddleware");
const optionalAuth = require("../middleware/optionalAuth");

const upload = multer({
  dest: path.join(__dirname, "..", "uploads"),
  limits: { fileSize: 15 * 1024 * 1024 },
});

// Turns multer's file-size error into a readable 400 instead of a 500
const single = (req, res, next) =>
  upload.single("image")(req, res, (err) => {
    if (err) {
      const message = err.code === "LIMIT_FILE_SIZE" ? "Image too large. Maximum size is 15MB." : err.message;
      return res.status(400).json({ error: message, message });
    }
    next();
  });

router.post("/detect", optionalAuth, single, diseaseController.detectDisease);
router.get("/history", auth, diseaseController.getHistory);

module.exports = router;
