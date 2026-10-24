const express = require("express");
const router = express.Router();

const controller = require("../controllers/communityController");
const auth = require("../middleware/authMiddleware");
const optionalAuth = require("../middleware/optionalAuth");

router.get("/questions", optionalAuth, controller.getQuestions);
router.post("/questions", auth, controller.addQuestion);
router.post("/questions/:id/reply", auth, controller.addReply);
router.post("/questions/:id/like", auth, controller.toggleLike);
router.post("/questions/:id/replies/:replyId/like", auth, controller.toggleReplyLike);
router.patch("/questions/:id/solved", auth, controller.toggleSolved);
router.delete("/questions/:id", auth, controller.deleteQuestion);

module.exports = router;
