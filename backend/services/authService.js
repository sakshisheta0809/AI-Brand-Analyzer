const { createHash, randomBytes, scrypt: scryptCallback, timingSafeEqual } = require("node:crypto");
const { promisify } = require("node:util");
const mongoose = require("mongoose");
const Session = require("../models/Session");
const User = require("../models/User");
const AppError = require("../utils/appError");
const { SESSION_MAX_AGE_SECONDS } = require("../utils/sessionCookie");

const scrypt = promisify(scryptCallback);

function requireDatabase() {
  if (mongoose.connection.readyState !== 1) {
    throw new AppError(503, "DATABASE_UNAVAILABLE", "Account storage is currently unavailable.");
  }
}

function hashSessionToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

async function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const passwordHash = await scrypt(password, salt, 64);
  return `scrypt$${salt}$${passwordHash.toString("hex")}`;
}

async function verifyPassword(password, encodedHash) {
  const [algorithm, salt, storedHash] = encodedHash.split("$");
  if (algorithm !== "scrypt" || !salt || !/^[a-f0-9]{128}$/i.test(storedHash || "")) {
    return false;
  }

  const stored = Buffer.from(storedHash, "hex");
  const candidate = await scrypt(password, salt, stored.length);
  return timingSafeEqual(candidate, stored);
}

async function register({ name, email, password }) {
  requireDatabase();
  const passwordHash = await hashPassword(password);
  try {
    return await User.create({ name, email, passwordHash });
  } catch (error) {
    if (error.code === 11000) {
      throw new AppError(409, "EMAIL_ALREADY_REGISTERED", "An account with this email already exists.");
    }
    throw error;
  }
}

async function login({ email, password }) {
  requireDatabase();
  const user = await User.findOne({ email }).select("+passwordHash");
  let passwordIsValid = false;
  if (user) {
    passwordIsValid = await verifyPassword(password, user.passwordHash);
  } else {
    await scrypt(password, "brandai-invalid-user-salt", 64);
  }
  if (!passwordIsValid) {
    throw new AppError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.");
  }
  return user;
}

async function createSession(userId) {
  requireDatabase();
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000);
  await Session.create({
    owner: userId,
    tokenHash: hashSessionToken(token),
    expiresAt,
  });
  return { token, expiresAt };
}

async function getUserForSession(token) {
  requireDatabase();
  const session = await Session.findOne({
    tokenHash: hashSessionToken(token),
    expiresAt: { $gt: new Date() },
  })
    .populate({ path: "owner", select: "name email createdAt" })
    .lean();
  return session?.owner || null;
}

async function revokeSession(token) {
  requireDatabase();
  if (!token) return;
  await Session.deleteOne({ tokenHash: hashSessionToken(token) });
}

module.exports = {
  createSession,
  getUserForSession,
  hashPassword,
  login,
  register,
  revokeSession,
  verifyPassword,
};
