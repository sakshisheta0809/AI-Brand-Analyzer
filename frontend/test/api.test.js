const assert = require("node:assert/strict");
const { test } = require("node:test");
const api = require("../js/api");

const originalFetch = global.fetch;

test("health check uses the centralized API base URL", async (t) => {
  let requestUrl;
  let requestOptions;
  global.fetch = async (url, options) => {
    requestUrl = url;
    requestOptions = options;
    return new Response(JSON.stringify({ status: "ok" }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };
  t.after(() => {
    global.fetch = originalFetch;
  });

  const response = await api.getHealth();

  assert.equal(api.baseUrl, "http://localhost:3000/api");
  assert.equal(requestUrl, "http://localhost:3000/api/health");
  assert.equal(requestOptions.method, "GET");
  assert.equal(response.status, "ok");
});

test("request helper serializes JSON and surfaces API validation errors", async (t) => {
  let requestOptions;
  global.fetch = async (url, options) => {
    requestOptions = options;
    return new Response(
      JSON.stringify({
        error: {
          code: "VALIDATION_ERROR",
          message: "Website URL is required.",
        },
      }),
      {
        status: 400,
        headers: { "Content-Type": "application/json" },
      },
    );
  };
  t.after(() => {
    global.fetch = originalFetch;
  });

  await assert.rejects(
    api.request("/analyzer/analyze", {
      method: "POST",
      body: { websiteUrl: "" },
    }),
    (error) => {
      assert.equal(error.status, 400);
      assert.equal(error.code, "VALIDATION_ERROR");
      assert.equal(error.message, "Website URL is required.");
      return true;
    },
  );
  assert.equal(requestOptions.headers["Content-Type"], "application/json");
  assert.deepEqual(JSON.parse(requestOptions.body), { websiteUrl: "" });
});

test("request helper accepts an empty 204 response", async (t) => {
  global.fetch = async () => new Response(null, { status: 204 });
  t.after(() => {
    global.fetch = originalFetch;
  });

  assert.equal(await api.request("/auth/logout", { method: "POST" }), null);
});

test("request helper reports network and malformed response errors", async (t) => {
  global.fetch = async () => {
    throw new TypeError("Connection refused");
  };
  t.after(() => {
    global.fetch = originalFetch;
  });

  await assert.rejects(api.getHealth(), /Unable to connect to the BrandAI API/);

  global.fetch = async () =>
    new Response("not-json", {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  await assert.rejects(api.getHealth(), /API returned invalid JSON/);
});
