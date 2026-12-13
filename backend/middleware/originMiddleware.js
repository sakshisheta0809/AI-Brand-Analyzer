const AppError = require("../utils/appError");
const { getAllowedOrigins } = require("../config/origins");

const unsafeMethods = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function verifyRequestOrigin(req, res, next) {
  if (!unsafeMethods.has(req.method)) {
    next();
    return;
  }

  const origin = req.get("origin");
  if (!origin) {
    next();
    return;
  }

  const requestOrigin = `${req.protocol}://${req.get("host")}`;
  if (origin === requestOrigin || getAllowedOrigins().includes(origin)) {
    next();
    return;
  }

  next(new AppError(403, "ORIGIN_NOT_ALLOWED", "This request origin is not allowed."));
}

module.exports = { verifyRequestOrigin };
