const express = require("express");

const router = express.Router();

const marketController = require("../controllers/marketController");
const optionalAuth = require("../middleware/optionalAuth");

router.get("/market/crops", optionalAuth, marketController.getCropList);
router.get("/market", optionalAuth, marketController.getMarketData);

module.exports = router;
