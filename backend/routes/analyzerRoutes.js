const express = require("express");
const {
  analyzeBrand,
  deleteAnalysis,
  getAnalysis,
  getDashboardStats,
  getLogo,
  listAnalyses,
} = require("../controllers/analyzerController");
const { analyzerLimiter } = require("../middleware/rateLimiters");
const { requireAuth } = require("../middleware/authMiddleware");
const {
  analyzerValidators,
  idValidators,
  listValidators,
  validateRequest,
} = require("../utils/validators");

const router = express.Router();

router.get("/", listValidators, validateRequest, requireAuth, listAnalyses);
router.get("/stats", requireAuth, getDashboardStats);
router.post("/analyze", analyzerLimiter, analyzerValidators, validateRequest, requireAuth, analyzeBrand);
router.get("/:id/logo", idValidators(), validateRequest, requireAuth, getLogo);
router.get("/:id", idValidators(), validateRequest, requireAuth, getAnalysis);
router.delete("/:id", idValidators(), validateRequest, requireAuth, deleteAnalysis);

// Keep the original root-level analyzer request available for existing clients.
router.post("/", analyzerLimiter, analyzerValidators, validateRequest, requireAuth, analyzeBrand);

module.exports = router;
