const assert = require("node:assert/strict");
const { test } = require("node:test");
const mongoose = require("mongoose");
const Brand = require("../models/Brand");

test("Brand schema defines all requested fields and timestamps", () => {
  const expectedPaths = [
    "owner",
    "websiteUrl",
    "businessName",
    "description",
    "industry",
    "productsAndServices",
    "targetAudience",
    "logo",
    "brandColors",
    "typography",
    "visualTheme",
    "competitors",
    "createdAt",
  ];

  for (const path of expectedPaths) {
    assert.ok(Brand.schema.path(path), `Expected schema path "${path}".`);
  }
  assert.equal(Brand.schema.options.timestamps, true);
  assert.equal(Brand.schema.path("owner").isRequired, true);
  assert.equal(Brand.schema.path("websiteUrl").isRequired, true);
});

test("Brand schema accepts structured brand profile data", async () => {
  const brand = new Brand({
    owner: new mongoose.Types.ObjectId(),
    websiteUrl: "https://example.com",
    businessName: "Example Business",
    description: "A sample business profile.",
    industry: "Retail",
    productsAndServices: [{ name: "Sample product", category: "Accessories" }],
    targetAudience: {
      summary: "People looking for everyday accessories.",
      interests: ["Design"],
    },
    logo: { url: "https://example.com/logo.png", altText: "Example logo" },
    brandColors: [{ name: "Forest", hex: "#17251F", usage: "Primary color" }],
    typography: { headingFont: "Manrope", bodyFont: "DM Sans" },
    visualTheme: { summary: "Minimal and natural", moods: ["Calm"] },
    competitors: [{ businessName: "Another Business", websiteUrl: "https://competitor.example" }],
    extractionMetadata: { aiEnrichmentStatus: "failed" },
  });

  await assert.doesNotReject(brand.validate());
});

test("Brand schema rejects invalid website URLs and color values", async () => {
  const brand = new Brand({
    owner: new mongoose.Types.ObjectId(),
    websiteUrl: "not-a-url",
    brandColors: [{ hex: "green" }],
  });
  await assert.rejects(brand.validate(), (error) => {
    assert.ok(error.errors.websiteUrl);
    assert.ok(error.errors["brandColors.0.hex"]);
    return true;
  });
});
