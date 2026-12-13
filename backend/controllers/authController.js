const asyncHandler = require("../utils/asyncHandler");
const authService = require("../services/authService");
const { clearSessionCookie, readSessionToken, setSessionCookie } = require("../utils/sessionCookie");

function publicUser(user) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    createdAt: user.createdAt,
  };
}

async function createAuthenticatedResponse(user, res, statusCode) {
  const session = await authService.createSession(user._id);
  setSessionCookie(res, session.token);
  res.status(statusCode).json({
    data: {
      user: publicUser(user),
      expiresAt: session.expiresAt,
    },
  });
}

const register = asyncHandler(async (req, res) => {
  const user = await authService.register(req.body);
  await createAuthenticatedResponse(user, res, 201);
});

const login = asyncHandler(async (req, res) => {
  const user = await authService.login(req.body);
  await createAuthenticatedResponse(user, res, 200);
});

const getCurrentUser = asyncHandler(async (req, res) => {
  res.json({ data: { user: publicUser(req.user) } });
});

const logout = asyncHandler(async (req, res) => {
  await authService.revokeSession(readSessionToken(req));
  clearSessionCookie(res);
  res.status(204).end();
});

module.exports = { getCurrentUser, login, logout, register };
