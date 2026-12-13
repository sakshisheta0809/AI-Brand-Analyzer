const express = require("express");
const { generateImage, getImage } = require("../controllers/imageController");
const { requireAuth } = require("../middleware/authMiddleware");
const { generationLimiter } = require("../middleware/rateLimiters");
const { idValidators, imageValidators, validateRequest } = require("../utils/validators");

const router = express.Router();

router.post("/generate", generationLimiter, imageValidators, validateRequest, requireAuth, generateImage);
router.get("/:id", idValidators(), validateRequest, requireAuth, getImage);

// Keep the original root-level image request available for existing clients.
router.post("/", generationLimiter, imageValidators, validateRequest, requireAuth, generateImage);

module.exports = router;
