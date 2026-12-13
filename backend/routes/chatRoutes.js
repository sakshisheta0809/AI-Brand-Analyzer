const express = require("express");
const { sendMessage } = require("../controllers/chatController");
const { requireAuth } = require("../middleware/authMiddleware");
const { generationLimiter } = require("../middleware/rateLimiters");
const { chatValidators, validateRequest } = require("../utils/validators");

const router = express.Router();

router.post("/message", generationLimiter, chatValidators, validateRequest, requireAuth, sendMessage);

// Keep the original root-level chat request available for existing clients.
router.post("/", generationLimiter, chatValidators, validateRequest, requireAuth, sendMessage);

module.exports = router;
