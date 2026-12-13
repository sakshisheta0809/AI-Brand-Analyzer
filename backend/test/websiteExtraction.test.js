const assert = require("node:assert/strict");
const { test } = require("node:test");
const { parseDocument } = require("htmlparser2");
const {
  collectStructuredData,
  countColors,
  buildVisualTheme,
  extractDescription,
  extractPageText,
  extractProducts,
  extractTextProducts,
  extractTypography,
  findHandoffTarget,
  findLogoCandidates,
  normalizeLogoImage,
} = require("../services/websiteService");
const { isPublicAddress, parsePublicUrl } = require("../utils/publicWebsiteFetcher");

test("website extraction reads structured products and services", () => {
  const document = parseDocument(`
    <script type="application/ld+json">
      {"@context":"https://schema.org","@graph":[
        {"@type":"Organization","name":"Example Studio"},
        {"@type":"Product","name":"Reusable Bottle","description":"A stainless-steel bottle."},
        {"@type":"Service","name":"Custom Engraving"}
      ]}
    </script>
  `);
  const records = collectStructuredData(document);
  const products = extractProducts(records);

  assert.equal(products.length, 2);
  assert.deepEqual(products.map((item) => item.name).sort(), ["Custom Engraving", "Reusable Bottle"]);
});

test("website extraction uses explicit product categories from titles and descriptions", () => {
  assert.deepEqual(
    extractTextProducts(
      "Airbnb",
      "Airbnb: Holiday Rentals, Cabins, Beach Houses, Unique Homes & Experiences",
      "",
    ),
    ["Holiday Rentals", "Cabins", "Beach Houses", "Unique Homes", "Experiences"],
  );
  assert.deepEqual(
    extractTextProducts(
      "Nike",
      "Nike - Official Online Store",
      "Official Online Store for Athletic Shoes, Clothing & Sports Gear. Shop now.",
    ),
    ["Athletic Shoes", "Clothing", "Sports Gear"],
  );
  assert.deepEqual(extractTextProducts("Example", "Example: Official Online Store", ""), []);
});

test("website extraction reads product microdata and prioritizes main-page evidence", () => {
  const document = parseDocument(`
    <header>Navigation-only content</header>
    <main>
      <h1>Running collection</h1>
      <img alt="Road running shoes">
      <div itemscope itemtype="https://schema.org/Product">
        <span itemprop="name">Air Runner</span>
        <meta itemprop="description" content="Lightweight running shoes">
      </div>
    </main>
    <footer>Footer-only content</footer>
  `);

  assert.deepEqual(extractProducts([], document), [
    { name: "Air Runner", description: "Lightweight running shoes", category: "Product" },
  ]);
  const pageText = extractPageText(document);
  assert.match(pageText, /Running collection/);
  assert.match(pageText, /Road running shoes/);
  assert.doesNotMatch(pageText, /Navigation-only|Footer-only/);
});

test("website extraction uses generic logo and description fallbacks", () => {
  const document = parseDocument(`
    <head>
      <meta property="og:image" content="/social-preview.jpg">
      <meta name="twitter:image" content="/twitter-preview.jpg">
      <link rel="icon" href="/favicon.ico">
    </head>
    <main>
      <img class="brand-logo" src="/brand-logo.avif" alt="Example Brand logo">
      <p>Example Brand helps travelers find places to stay in destinations around the world.</p>
    </main>
  `);
  const metadata = new Map([
    ["og:image", "/social-preview.jpg"],
    ["twitter:image", "/twitter-preview.jpg"],
  ]);
  const logoCandidates = findLogoCandidates(document, {}, metadata, "https://example.com/");

  assert.deepEqual(logoCandidates, [
    "https://example.com/brand-logo.avif",
    "https://example.com/social-preview.jpg",
    "https://example.com/twitter-preview.jpg",
    "https://example.com/favicon.ico",
  ]);
  assert.equal(
    extractDescription(document, {}, new Map()),
    "Example Brand helps travelers find places to stay in destinations around the world.",
  );
});

test("website extraction follows safe regional handoff pages without submitting form data", () => {
  const document = parseDocument(`
    <title>Redirecting to www.example.co.in</title>
    <form action="https://www.example.co.in/region/handoff">
      <input type="hidden" name="payload" value="sensitive-handoff-state">
    </form>
  `);

  assert.equal(
    findHandoffTarget(document, "https://www.example.com/"),
    "https://www.example.co.in/",
  );
  assert.equal(findHandoffTarget(parseDocument("<title>Redirecting elsewhere</title>"), "https://example.com/"), "");
});

test("website extraction identifies CSS colors and typefaces", () => {
  assert.deepEqual(countColors("#C08844 #C08844 rgb(23, 37, 31)"), [
    { hex: "#C08844" },
    { hex: "#17251F" },
  ]);
  assert.deepEqual(extractTypography('h1 { font-family: "Brand Display", sans-serif; } p { font-family: "Body Sans"; }'), [
    "Brand Display",
    "Body Sans",
  ]);
  assert.deepEqual(
    extractTypography(
      ':root { --default-font-family: "Brand Sans", sans-serif; } h1 { font-family: var(--default-font-family); } p { font-family: "Body Tall", sans-serif; }',
    ),
    ["Brand Sans", "Body Tall"],
  );
  assert.equal(
    buildVisualTheme([{ hex: "#123456" }], { headingFont: "Brand Sans", bodyFont: "Body Sans" }).summary,
    "Website colors: #123456. Heading typeface: Brand Sans. Body typeface: Body Sans.",
  );
});

test("website extraction converts SVG logos to browser-safe PNG data", async () => {
  const svg = Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><circle cx="16" cy="16" r="12" fill="#126A43"/></svg>',
  );
  const logo = await normalizeLogoImage({
    contentType: "image/svg+xml; charset=utf-8",
    bodyBuffer: svg,
  });

  assert.equal(logo.contentType, "image/png");
  assert.deepEqual(logo.imageData.subarray(0, 8), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const untypedRaster = await normalizeLogoImage({
    contentType: "application/octet-stream",
    bodyBuffer: logo.imageData,
  });
  assert.equal(untypedRaster.contentType, "image/png");
  assert.equal(
    await normalizeLogoImage({ contentType: "text/html", bodyBuffer: Buffer.from("<html>") }),
    null,
  );
});

test("website fetcher rejects local, non-HTTP, and nonstandard-port URLs", () => {
  assert.throws(() => parsePublicUrl("http://localhost"), { code: "UNSUPPORTED_WEBSITE_URL" });
  assert.throws(() => parsePublicUrl("file:///etc/passwd"), { code: "UNSUPPORTED_WEBSITE_URL" });
  assert.throws(() => parsePublicUrl("https://example.com:8443"), {
    code: "UNSUPPORTED_WEBSITE_URL",
  });
  assert.equal(isPublicAddress("127.0.0.1"), false);
  assert.equal(isPublicAddress("10.0.0.8"), false);
  assert.equal(isPublicAddress("::1"), false);
  assert.equal(isPublicAddress("8.8.8.8"), true);
});
