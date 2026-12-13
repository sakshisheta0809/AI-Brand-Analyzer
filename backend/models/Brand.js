const mongoose = require("mongoose");

const { Schema } = mongoose;

function isHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

const productOrServiceSchema = new Schema({
  name: {
    type: String,
    required: true,
    trim: true,
    maxlength: 160,
  },
  description: {
    type: String,
    trim: true,
    maxlength: 2000,
  },
  category: {
    type: String,
    trim: true,
    maxlength: 100,
  },
});

const audienceSchema = new Schema(
  {
    summary: {
      type: String,
      trim: true,
      maxlength: 2000,
    },
    demographics: {
      ageRange: { type: String, trim: true, maxlength: 80 },
      locations: [{ type: String, trim: true, maxlength: 120 }],
      occupations: [{ type: String, trim: true, maxlength: 120 }],
    },
    interests: [{ type: String, trim: true, maxlength: 120 }],
    painPoints: [{ type: String, trim: true, maxlength: 300 }],
    source: { type: String, enum: ["website", "ai_inferred"], default: "website" },
  },
  { _id: false },
);

const logoSchema = new Schema(
  {
    url: {
      type: String,
      trim: true,
      maxlength: 2048,
      validate: {
        validator: (value) => !value || isHttpUrl(value),
        message: "Logo URL must use HTTP or HTTPS.",
      },
    },
    altText: {
      type: String,
      trim: true,
      maxlength: 300,
    },
    contentType: { type: String, enum: ["image/png", "image/jpeg", "image/webp"] },
    hasImage: { type: Boolean, default: false },
    imageData: { type: Buffer, select: false },
  },
  { _id: false },
);

const brandColorSchema = new Schema(
  {
    name: { type: String, trim: true, maxlength: 80 },
    hex: {
      type: String,
      required: true,
      uppercase: true,
      match: /^#(?:[0-9A-F]{3,4}|[0-9A-F]{6}|[0-9A-F]{8})$/,
    },
    usage: { type: String, trim: true, maxlength: 200 },
  },
  { _id: false },
);

const typographySchema = new Schema(
  {
    headingFont: { type: String, trim: true, maxlength: 120 },
    bodyFont: { type: String, trim: true, maxlength: 120 },
    accentFont: { type: String, trim: true, maxlength: 120 },
    notes: { type: String, trim: true, maxlength: 1000 },
  },
  { _id: false },
);

const visualThemeSchema = new Schema(
  {
    summary: { type: String, trim: true, maxlength: 2000 },
    moods: [{ type: String, trim: true, maxlength: 80 }],
    styles: [{ type: String, trim: true, maxlength: 80 }],
    imageryNotes: { type: String, trim: true, maxlength: 1000 },
    source: { type: String, enum: ["website", "ai_inferred"], default: "website" },
  },
  { _id: false },
);

const competitorSchema = new Schema({
  businessName: { type: String, trim: true, maxlength: 160 },
  websiteUrl: {
    type: String,
    trim: true,
    maxlength: 2048,
    validate: {
      validator: (value) => !value || isHttpUrl(value),
      message: "Competitor website URL must use HTTP or HTTPS.",
    },
  },
  description: { type: String, trim: true, maxlength: 1000 },
  isAiSuggested: { type: Boolean, default: false },
  confidence: { type: Number, min: 0, max: 1 },
});

const extractionMetadataSchema = new Schema(
  {
    sourceUrl: { type: String, trim: true, maxlength: 2048 },
    pageTitle: { type: String, trim: true, maxlength: 300 },
    extractedAt: { type: Date },
    aiEnrichmentStatus: {
      type: String,
      enum: ["complete", "not_configured", "failed"],
      default: "not_configured",
    },
    warnings: [
      {
        code: { type: String, trim: true, maxlength: 80 },
        message: { type: String, trim: true, maxlength: 300 },
      },
    ],
  },
  { _id: false },
);

const brandSchema = new Schema(
  {
    owner: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    websiteUrl: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2048,
      validate: {
        validator: isHttpUrl,
        message: "Website URL must use HTTP or HTTPS.",
      },
    },
    businessName: {
      type: String,
      trim: true,
      maxlength: 160,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 4000,
    },
    industry: {
      type: String,
      trim: true,
      maxlength: 120,
    },
    productsAndServices: {
      type: [productOrServiceSchema],
      default: [],
    },
    targetAudience: {
      type: audienceSchema,
      default: undefined,
    },
    logo: {
      type: logoSchema,
      default: undefined,
    },
    brandColors: {
      type: [brandColorSchema],
      default: [],
    },
    typography: {
      type: typographySchema,
      default: undefined,
    },
    visualTheme: {
      type: visualThemeSchema,
      default: undefined,
    },
    competitors: {
      type: [competitorSchema],
      default: [],
    },
    extractionMetadata: {
      type: extractionMetadataSchema,
      default: undefined,
    },
  },
  {
    timestamps: true,
    minimize: false,
  },
);

brandSchema.index({ websiteUrl: 1, createdAt: -1 });

module.exports = mongoose.models.Brand || mongoose.model("Brand", brandSchema);
