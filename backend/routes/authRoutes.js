const express = require("express");
const { getCurrentUser, login, logout, register } = require("../controllers/authController");
const { requireAuth } = require("../middleware/authMiddleware");
const { authLimiter } = require("../middleware/rateLimiters");
const { authValidators, validateRequest } = require("../utils/validators");

const router = express.Router();

router.post("/register", authLimiter, authValidators.register, validateRequest, register);
router.post("/login", authLimiter, authValidators.login, validateRequest, login);
router.get("/me", requireAuth, getCurrentUser);
router.post("/logout", requireAuth, logout);

module.exports = router;
