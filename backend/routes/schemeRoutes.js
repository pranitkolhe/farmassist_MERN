const express = require("express");
const router = express.Router();
const schemeController = require("../controllers/schemeController");
const auth = require("../middleware/authMiddleware");
const optionalAuth = require("../middleware/optionalAuth");

router.get("/", optionalAuth, schemeController.getAllSchemes);
router.post("/apply", auth, schemeController.applyForScheme);
router.delete("/apply/:schemeId", auth, schemeController.withdrawScheme);
router.get("/my", auth, schemeController.getUserSchemes);

module.exports = router;
