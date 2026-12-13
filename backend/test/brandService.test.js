const assert = require("node:assert/strict");
const { test } = require("node:test");
const mongoose = require("mongoose");
const Brand = require("../models/Brand");
const AppError = require("../utils/appError");
const aiService = require("../services/aiService");
const brandService = require("../services/brandService");
const websiteService = require("../services/websiteService");

test("brand analysis saves website data when AI enrichment fails", async () => {
  const previousState = Object.getOwnPropertyDescriptor(mongoose.connection, "readyState");
  const previousCreate = Brand.create;
  const previousFetchWebsite = websiteService.fetchWebsite;
  const previousIsConfigured = aiService.isConfigured;
  const previousEnrichBrandProfile = aiService.enrichBrandProfile;
  const previousWarn = console.warn;
  const websiteProfile = {
    websiteUrl: "https://example.com",
    businessName: "Example",
    description: "Website-derived business description.",
    productsAndServices: [{ name: "Example service", category: "Website text" }],
    extractionMetadata: { warnings: [] },
  };
  let savedProfile;

  Object.defineProperty(mongoose.connection, "readyState", {
    configurable: true,
    value: 1,
  });
  websiteService.fetchWebsite = async () => ({ ...websiteProfile });
  aiService.isConfigured = () => true;
  aiService.enrichBrandProfile = async () => {
    throw new AppError(502, "AI_PROVIDER_ERROR", "Provider credits are exhausted.");
  };
  Brand.create = async (profile) => {
    savedProfile = profile;
    return { toObject: () => ({ ...profile, _id: "0123456789abcdef01234567" }) };
  };
  console.warn = () => {};

  try {
    const result = await brandService.analyzeBrand(
      { websiteUrl: websiteProfile.websiteUrl },
      "abcdef0123456789abcdef01",
    );

    assert.equal(result.businessName, "Example");
    assert.equal(result.productsAndServices[0].name, "Example service");
    assert.equal(savedProfile.extractionMetadata.aiEnrichmentStatus, "failed");
    assert.equal(savedProfile.extractionMetadata.warnings[0].code, "AI_ENRICHMENT_FAILED");
  } finally {
    Brand.create = previousCreate;
    websiteService.fetchWebsite = previousFetchWebsite;
    aiService.isConfigured = previousIsConfigured;
    aiService.enrichBrandProfile = previousEnrichBrandProfile;
    console.warn = previousWarn;
    if (previousState) {
      Object.defineProperty(mongoose.connection, "readyState", previousState);
    } else {
      delete mongoose.connection.readyState;
    }
  }
});

test("profile deletion is scoped to the signed-in owner", async () => {
  const previousState = Object.getOwnPropertyDescriptor(mongoose.connection, "readyState");
  const previousDeleteOne = Brand.deleteOne;
  const id = "0123456789abcdef01234567";
  const ownerId = "abcdef0123456789abcdef01";
  let filter;

  Object.defineProperty(mongoose.connection, "readyState", {
    configurable: true,
    value: 1,
  });
  Brand.deleteOne = async (query) => {
    filter = query;
    return { deletedCount: 1 };
  };

  try {
    await brandService.deleteBrandAnalysis(id, ownerId);
    assert.deepEqual(filter, { _id: id, owner: ownerId });
  } finally {
    Brand.deleteOne = previousDeleteOne;
    if (previousState) {
      Object.defineProperty(mongoose.connection, "readyState", previousState);
    } else {
      delete mongoose.connection.readyState;
    }
  }
});

test("profile deletion reports when the profile does not belong to the owner", async () => {
  const previousState = Object.getOwnPropertyDescriptor(mongoose.connection, "readyState");
  const previousDeleteOne = Brand.deleteOne;

  Object.defineProperty(mongoose.connection, "readyState", {
    configurable: true,
    value: 1,
  });
  Brand.deleteOne = async () => ({ deletedCount: 0 });

  try {
    await assert.rejects(
      brandService.deleteBrandAnalysis("0123456789abcdef01234567", "abcdef0123456789abcdef01"),
      { statusCode: 404, code: "ANALYSIS_NOT_FOUND" },
    );
  } finally {
    Brand.deleteOne = previousDeleteOne;
    if (previousState) {
      Object.defineProperty(mongoose.connection, "readyState", previousState);
    } else {
      delete mongoose.connection.readyState;
    }
  }
});
