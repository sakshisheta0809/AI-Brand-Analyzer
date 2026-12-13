const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { app, startServer } = require("../server");

let server;
let baseUrl;

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
});

async function postJson(path, payload) {
  return fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

async function get(path) {
  return fetch(`${baseUrl}${path}`);
}

test("health endpoint reports API and database status", async () => {
  const response = await get("/api/health");
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.status, "ok");
  assert.equal(body.service, "brandai-api");
  assert.ok(
    ["connected", "connecting", "disconnected", "disconnecting", "not_configured", "unknown"].includes(
      body.database,
    ),
  );
});

test("auth endpoints validate credentials and protected routes reject anonymous access", async () => {
  const invalidRegistration = await postJson("/api/auth/register", {
    name: "Brand Owner",
    email: "not-an-email",
    password: "short",
  });
  const registrationBody = await invalidRegistration.json();
  const currentUser = await get("/api/auth/me");
  const currentUserBody = await currentUser.json();
  const protectedBrands = await get("/api/analyzer?limit=5");
  const protectedImages = await get("/api/images/0123456789abcdef01234567");

  assert.equal(invalidRegistration.status, 400);
  assert.equal(registrationBody.error.code, "VALIDATION_ERROR");
  assert.ok(registrationBody.error.details.some((error) => error.field === "email"));
  assert.ok(registrationBody.error.details.some((error) => error.field === "password"));
  assert.equal(currentUser.status, 401);
  assert.equal(currentUserBody.error.code, "AUTHENTICATION_REQUIRED");
  assert.equal(protectedBrands.status, 401);
  assert.equal(protectedImages.status, 401);
});

test("valid registration reports unavailable account storage without creating an account", async () => {
  const response = await postJson("/api/auth/register", {
    name: "Brand Owner",
    email: "owner@example.com",
    password: "abc123",
  });
  const body = await response.json();

  assert.equal(response.status, 503);
  assert.equal(body.error.code, "DATABASE_UNAVAILABLE");
});

test("startup rejects an occupied port", async () => {
  const originalPort = process.env.PORT;
  const originalMongoUri = process.env.MONGODB_URI;
  process.env.PORT = String(server.address().port);
  process.env.MONGODB_URI = "";

  try {
    await assert.rejects(startServer(), (error) => error.code === "EADDRINUSE");
  } finally {
    if (originalPort === undefined) delete process.env.PORT;
    else process.env.PORT = originalPort;
    if (originalMongoUri === undefined) delete process.env.MONGODB_URI;
    else process.env.MONGODB_URI = originalMongoUri;
  }
});

test("analyzer endpoint rejects a missing website URL", async () => {
  const response = await postJson("/api/analyzer/analyze", { brandName: "Example" });
  const body = await response.json();

  assert.equal(response.status, 400);
  assert.equal(body.error.code, "VALIDATION_ERROR");
  assert.equal(body.error.details[0].field, "websiteUrl");
});

test("malformed JSON returns a safe 400 error through the centralized handler", async () => {
  const response = await fetch(`${baseUrl}/api/chat/message`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: '{"message": }',
  });
  const body = await response.json();

  assert.equal(response.status, 400);
  assert.equal(body.error.code, "INVALID_JSON");
  assert.equal(body.error.message, "Request body must contain valid JSON.");
});

test("analyzer endpoint rejects URLs outside HTTP and HTTPS", async () => {
  const response = await postJson("/api/analyzer/analyze", { websiteUrl: "ftp://example.com" });
  const body = await response.json();

  assert.equal(response.status, 400);
  assert.equal(body.error.details[0].field, "websiteUrl");
});

test("analyzer endpoint validates optional brand field lengths", async () => {
  const response = await postJson("/api/analyzer/analyze", {
    websiteUrl: "https://example.com",
    brandName: "B".repeat(121),
  });
  const body = await response.json();

  assert.equal(response.status, 400);
  assert.equal(body.error.details[0].field, "brandName");
});

test("analyzer endpoint reports unavailable storage instead of fabricating analysis", async () => {
  const response = await postJson("/api/analyzer/analyze", {
    websiteUrl: "https://example.com",
  });
  const body = await response.json();

  assert.equal(response.status, 401);
  assert.equal(body.error.code, "AUTHENTICATION_REQUIRED");
});

test("analysis retrieval validates IDs and reports unavailable storage", async () => {
  const invalidResponse = await get("/api/analyzer/not-an-object-id");
  const invalidBody = await invalidResponse.json();
  const validResponse = await get("/api/analyzer/0123456789abcdef01234567");
  const validBody = await validResponse.json();
  const deleteResponse = await fetch(`${baseUrl}/api/analyzer/0123456789abcdef01234567`, {
    method: "DELETE",
  });
  const invalidDeleteResponse = await fetch(`${baseUrl}/api/analyzer/not-an-object-id`, {
    method: "DELETE",
  });
  const invalidDeleteBody = await invalidDeleteResponse.json();

  assert.equal(invalidResponse.status, 400);
  assert.equal(invalidBody.error.details[0].field, "id");
  assert.equal(validResponse.status, 401);
  assert.equal(validBody.error.code, "AUTHENTICATION_REQUIRED");
  assert.equal(deleteResponse.status, 401);
  assert.equal(invalidDeleteResponse.status, 400);
  assert.equal(invalidDeleteBody.error.details[0].field, "id");
});

test("dashboard stats require an authenticated account", async () => {
  const response = await get("/api/analyzer/stats");
  const body = await response.json();

  assert.equal(response.status, 401);
  assert.equal(body.error.code, "AUTHENTICATION_REQUIRED");
});

test("legacy analysis endpoint remains available and reports unavailable storage", async () => {
  const response = await postJson("/api/analysis", {
    websiteUrl: "https://example.com",
  });
  const body = await response.json();

  assert.equal(response.status, 401);
  assert.equal(body.error.code, "AUTHENTICATION_REQUIRED");
});

test("chat endpoint validates brand-bound messages and reports unavailable storage", async () => {
  const invalidResponse = await postJson("/api/chat/message", {});
  const invalidBody = await invalidResponse.json();
  const validResponse = await postJson("/api/chat/message", {
    brandId: "0123456789abcdef01234567",
    message: "Create a launch post.",
  });
  const validBody = await validResponse.json();
  const legacyResponse = await postJson("/api/chat", {
    brandId: "0123456789abcdef01234567",
    message: "Compatibility check.",
  });

  assert.equal(invalidResponse.status, 400);
  assert.equal(invalidBody.error.details[0].field, "brandId");
  assert.equal(validResponse.status, 401);
  assert.equal(validBody.error.code, "AUTHENTICATION_REQUIRED");
  assert.equal(legacyResponse.status, 401);
});

test("image endpoint validates brand-bound prompts and reports unavailable storage", async () => {
  const invalidResponse = await postJson("/api/images/generate", {});
  const invalidBody = await invalidResponse.json();
  const validResponse = await postJson("/api/images/generate", {
    brandId: "0123456789abcdef01234567",
    prompt: "A product image",
  });
  const validBody = await validResponse.json();
  const legacyResponse = await postJson("/api/images", {
    brandId: "0123456789abcdef01234567",
    prompt: "Compatibility check.",
  });

  assert.equal(invalidResponse.status, 400);
  assert.equal(invalidBody.error.details[0].field, "brandId");
  assert.equal(validResponse.status, 401);
  assert.equal(validBody.error.code, "AUTHENTICATION_REQUIRED");
  assert.equal(legacyResponse.status, 401);
});

test("image retrieval validates IDs and reports unavailable storage", async () => {
  const invalidResponse = await get("/api/images/not-an-object-id");
  const invalidBody = await invalidResponse.json();
  const validResponse = await get("/api/images/0123456789abcdef01234567");
  const validBody = await validResponse.json();

  assert.equal(invalidResponse.status, 400);
  assert.equal(invalidBody.error.details[0].field, "id");
  assert.equal(validResponse.status, 401);
  assert.equal(validBody.error.code, "AUTHENTICATION_REQUIRED");
});

test("CORS allows configured local frontend origins and rejects unknown origins", async () => {
  const allowedResponse = await fetch(`${baseUrl}/api/health`, {
    headers: { Origin: "http://localhost:8080" },
  });
  const deniedResponse = await fetch(`${baseUrl}/api/health`, {
    headers: { Origin: "https://untrusted.example" },
  });
  const deniedWrite = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers: {
      Origin: "https://untrusted.example",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({}),
  });

  assert.equal(allowedResponse.headers.get("access-control-allow-origin"), "http://localhost:8080");
  assert.equal(allowedResponse.headers.get("access-control-allow-credentials"), "true");
  assert.equal(deniedResponse.status, 200);
  assert.equal(deniedResponse.headers.get("access-control-allow-origin"), null);
  assert.equal(deniedWrite.status, 403);
});
