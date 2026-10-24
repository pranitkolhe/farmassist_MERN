const express = require("express");
const router = express.Router();
const weatherController = require("../controllers/weatherController");
const optionalAuth = require("../middleware/optionalAuth");

router.get("/search", weatherController.searchLocations);
router.get("/", optionalAuth, weatherController.getWeather);

module.exports = router;
