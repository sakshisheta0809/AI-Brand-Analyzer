const mongoose = require("mongoose");
const Brand = require("../models/Brand");
const AppError = require("../utils/appError");
const aiService = require("./aiService");
const websiteService = require("./websiteService");

function requireDatabase() {
  if (mongoose.connection.readyState !== 1) {
    throw new AppError(503, "DATABASE_UNAVAILABLE", "Brand storage is currently unavailable.");
  }
}

async function analyzeBrand(input, ownerId) {
  requireDatabase();
  let profile;
  let extractionFailed = false;
  try {
    profile = await websiteService.fetchWebsite(input);
  } catch (error) {
    const recoverable = new Set([
      "WEBSITE_HTTP_ERROR",
      "WEBSITE_FETCH_FAILED",
      "WEBSITE_DNS_FAILED",
      "WEBSITE_TIMEOUT",
      "WEBSITE_REDIRECT_FAILED",
      "WEBSITE_TOO_LARGE",
      "WEBSITE_NOT_HTML",
    ]);
    if (!(error instanceof AppError) || !recoverable.has(error.code)) throw error;

    extractionFailed = true;
    const fallbackUrl = new URL(input.websiteUrl);
    const fallbackName = String(input.brandName || "").trim()
      || fallbackUrl.hostname
        .replace(/^www\d*\./i, "")
        .split(".")[0]
        .replace(/[-_]+/g, " ")
        .replace(/\b\w/g, (letter) => letter.toUpperCase());
    profile = {
      websiteUrl: fallbackUrl.href,
      businessName: fallbackName,
      description: "",
      industry: String(input.industry || "").trim(),
      productsAndServices: [],
      targetAudience: undefined,
      logo: { hasImage: false },
      brandColors: [],
      typography: {},
      visualTheme: undefined,
      competitors: [],
      extractionMetadata: {
        sourceUrl: fallbackUrl.href,
        extractedAt: new Date(),
        aiEnrichmentStatus: "failed",
        warnings: [],
      },
    };
  }

  if (aiService.isConfigured()) {
    try {
      profile = await aiService.enrichBrandProfile(profile);
    } catch (error) {
      if (
        !(error instanceof AppError) ||
        !["AI_PROVIDER_ERROR", "AI_INVALID_RESPONSE"].includes(error.code)
      ) {
        throw error;
      }

      console.warn("AI brand enrichment failed; saving website-derived details only.", {
        code: error.code,
      });
      profile.extractionMetadata = {
        ...profile.extractionMetadata,
        aiEnrichmentStatus: "failed",
        warnings: [
          ...profile.extractionMetadata.warnings,
          {
            code: "AI_ENRICHMENT_FAILED",
            message:
              "Website details were saved, but AI enrichment failed. Check API credits, key, and model access, then reanalyze for audience and competitor insights.",
          },
        ],
      };
    }
  } else if (!extractionFailed) {
    profile.extractionMetadata = {
      ...profile.extractionMetadata,
      aiEnrichmentStatus: "not_configured",
      warnings: [],
    };
  }

  const saved = await Brand.create({ ...profile, owner: ownerId });
  const result = saved.toObject({ versionKey: false });
  if (result.logo) delete result.logo.imageData;
  return result;
}

async function listBrandAnalyses(limit = 20, ownerId) {
  requireDatabase();
  const [analyses, total] = await Promise.all([
    Brand.find({ owner: ownerId }).sort({ createdAt: -1 }).limit(limit).select("-__v").lean(),
    Brand.countDocuments({ owner: ownerId }),
  ]);
  return { analyses, total };
}

async function getDashboardStats(ownerId) {
  requireDatabase();
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  start.setUTCDate(start.getUTCDate() - 6);
  const owner = new mongoose.Types.ObjectId(ownerId);

  const [totalBrands, latest, itemCounts, competitorCounts, activity] = await Promise.all([
    Brand.countDocuments({ owner }),
    Brand.findOne({ owner }).sort({ createdAt: -1 }).select("createdAt").lean(),
    Brand.aggregate([
      { $match: { owner } },
      {
        $project: {
          count: { $size: { $ifNull: ["$productsAndServices", []] } },
        },
      },
      { $group: { _id: null, total: { $sum: "$count" } } },
    ]),
    Brand.aggregate([
      { $match: { owner } },
      {
        $project: {
          count: {
            $size: {
              $filter: {
                input: { $ifNull: ["$competitors", []] },
                as: "competitor",
                cond: { $eq: ["$$competitor.isAiSuggested", true] },
              },
            },
          },
        },
      },
      { $group: { _id: null, total: { $sum: "$count" } } },
    ]),
    Brand.aggregate([
      { $match: { owner, createdAt: { $gte: start } } },
      {
        $group: {
          _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: "UTC" } },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]),
  ]);

  return {
    totalBrands,
    productsAndServices: itemCounts[0]?.total || 0,
    competitorSuggestions: competitorCounts[0]?.total || 0,
    latestCreatedAt: latest?.createdAt || null,
    activity: activity.map(({ _id, count }) => ({ date: _id, count })),
  };
}

async function getBrandAnalysis(id, ownerId) {
  requireDatabase();
  const brand = await Brand.findOne({ _id: id, owner: ownerId }).select("-__v").lean();
  if (!brand) {
    throw new AppError(404, "ANALYSIS_NOT_FOUND", "No brand analysis was found for this ID.");
  }
  return brand;
}

async function deleteBrandAnalysis(id, ownerId) {
  requireDatabase();
  const result = await Brand.deleteOne({ _id: id, owner: ownerId });
  if (result.deletedCount === 0) {
    throw new AppError(404, "ANALYSIS_NOT_FOUND", "No brand analysis was found for this account.");
  }
}

async function getBrandLogo(id, ownerId) {
  requireDatabase();
  const brand = await Brand.findOne({ _id: id, owner: ownerId }).select("+logo.imageData");
  if (!brand?.logo?.imageData || !brand.logo.contentType) {
    throw new AppError(404, "LOGO_NOT_FOUND", "No downloadable brand logo was found for this profile.");
  }
  const storedImage = brand.logo.imageData;
  const imageData = Buffer.isBuffer(storedImage)
    ? storedImage
    : Buffer.isBuffer(storedImage.buffer)
      ? storedImage.buffer
      : ArrayBuffer.isView(storedImage)
        ? Buffer.from(storedImage.buffer, storedImage.byteOffset, storedImage.byteLength)
        : null;
  if (!imageData?.length) {
    throw new AppError(500, "LOGO_STORAGE_INVALID", "The saved brand logo could not be read.");
  }
  return { imageData, contentType: brand.logo.contentType };
}

module.exports = {
  analyzeBrand,
  listBrandAnalyses,
  getDashboardStats,
  getBrandAnalysis,
  deleteBrandAnalysis,
  getBrandLogo,
};
