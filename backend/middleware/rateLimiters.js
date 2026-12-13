const { rateLimit } = require("express-rate-limit");

function createLimiter(limit, message) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    handler(req, res) {
      res.status(429).json({
        error: {
          code: "RATE_LIMITED",
          message,
        },
      });
    },
  });
}

module.exports = {
  authLimiter: createLimiter(10, "Too many account requests. Try again later."),
  analyzerLimiter: createLimiter(10, "Too many website analyses. Try again later."),
  generationLimiter: createLimiter(6, "Too many AI generation requests. Try again later."),
};
