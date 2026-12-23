const express = require("express");
const router = express.Router();
const { explainCropReport } = require("../controllers/reportController");
const authMiddleware = require("../middleware/authMiddleware");

router.post("/crop/:cropId/explain", authMiddleware, explainCropReport);

module.exports = router;
