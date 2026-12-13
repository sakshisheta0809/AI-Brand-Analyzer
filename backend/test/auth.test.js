const assert = require("node:assert/strict");
const { test } = require("node:test");
const { hashPassword, verifyPassword } = require("../services/authService");
const { readSessionToken, setSessionCookie } = require("../utils/sessionCookie");
const Session = require("../models/Session");
const User = require("../models/User");
const GeneratedImage = require("../models/GeneratedImage");

test("password hashes are salted and accept only the matching password", async () => {
  const firstHash = await hashPassword("correct-horse-battery");
  const secondHash = await hashPassword("correct-horse-battery");

  assert.notEqual(firstHash, "correct-horse-battery");
  assert.notEqual(firstHash, secondHash);
  assert.equal(await verifyPassword("correct-horse-battery", firstHash), true);
  assert.equal(await verifyPassword("wrong-password", firstHash), false);
  assert.equal(await verifyPassword("anything", "invalid-hash"), false);
});

test("session cookies are HttpOnly and scoped to the API", () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const headers = [];
  process.env.NODE_ENV = "production";

  try {
    setSessionCookie({ append: (name, value) => headers.push([name, value]) }, "token-value");
  } finally {
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
  }

  assert.equal(headers[0][0], "Set-Cookie");
  assert.match(headers[0][1], /HttpOnly/);
  assert.match(headers[0][1], /Secure/);
  assert.match(headers[0][1], /SameSite=Lax/);
  assert.match(headers[0][1], /Path=\/api/);
});

test("session cookie parsing returns only the named cookie", () => {
  const request = {
    get: () => "theme=dark; brandai_session=session-token; other=value",
  };
  assert.equal(readSessionToken(request), "session-token");
});

test("user credentials are private fields and sessions expire automatically", () => {
  assert.equal(User.schema.path("passwordHash").options.select, false);
  assert.equal(User.schema.path("email").options.unique, true);
  assert.equal(Session.schema.path("tokenHash").options.select, false);
  assert.equal(Session.schema.path("expiresAt").options.expires, 0);
  assert.equal(GeneratedImage.schema.path("owner").isRequired, true);
});
