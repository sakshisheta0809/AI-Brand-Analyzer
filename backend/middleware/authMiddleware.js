const asyncHandler = require("../utils/asyncHandler");
const AppError = require("../utils/appError");
const authService = require("../services/authService");
const { clearSessionCookie, readSessionToken } = require("../utils/sessionCookie");

const requireAuth = asyncHandler(async (req, res, next) => {
  const token = readSessionToken(req);
  if (!token) {
    throw new AppError(401, "AUTHENTICATION_REQUIRED", "Sign in to access this resource.");
  }

  const user = await authService.getUserForSession(token);
  if (!user) {
    clearSessionCookie(res);
    throw new AppError(401, "SESSION_EXPIRED", "Your session has expired. Sign in again.");
  }

  req.user = user;
  next();
});

module.exports = { requireAuth };
