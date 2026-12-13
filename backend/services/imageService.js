const mongoose = require("mongoose");
const sharp = require("sharp");
const Brand = require("../models/Brand");
const GeneratedImage = require("../models/GeneratedImage");
const AppError = require("../utils/appError");
const aiService = require("./aiService");

const IMAGE_SIZE = 1024;

function escapeXml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function brandAccent(brand) {
  const color = brand.brandColors?.find((item) => /^#[0-9A-F]{6}$/i.test(item.hex || ""));
  return color?.hex || "#B69A66";
}

function safeHex(value, fallback) {
  return /^#[0-9A-F]{6}$/i.test(value || "") ? value : fallback;
}

function createLocalBackground(brand) {
  const colors = (brand.brandColors || []).map((item) => item.hex).filter(Boolean);
  const base = safeHex(colors[0], "#1A2A25");
  const accent = safeHex(colors[1] || brandAccent(brand), "#B69A66");
  const light = safeHex(colors[2], "#F2EEE5");
  return Buffer.from(
    `<svg width="${IMAGE_SIZE}" height="${IMAGE_SIZE}" xmlns="http://www.w3.org/2000/svg"><defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${base}"/><stop offset=".58" stop-color="${accent}"/><stop offset="1" stop-color="${light}"/></linearGradient>
      <filter id="blur"><feGaussianBlur stdDeviation="34"/></filter>
    </defs><rect width="1024" height="1024" fill="url(#bg)"/>
      <circle cx="860" cy="170" r="260" fill="${light}" opacity=".16" filter="url(#blur)"/>
      <circle cx="170" cy="760" r="220" fill="${accent}" opacity=".42" filter="url(#blur)"/>
      <path d="M-120 760 C180 540 390 1020 1144 420 L1144 1044 L-120 1044 Z" fill="${base}" opacity=".58"/>
      <path d="M-40 230 C230 140 420 260 690 -20" fill="none" stroke="${light}" stroke-width="18" opacity=".16"/>
      <circle cx="824" cy="610" r="138" fill="none" stroke="${light}" stroke-width="22" opacity=".22"/>
      <rect x="62" y="62" width="900" height="900" rx="54" fill="none" stroke="${light}" stroke-width="2" opacity=".22"/>
    </svg>`,
    "utf8",
  );
}

function createOverlaySvg(brand, accent) {
  const name = escapeXml(brand.businessName || "Your Brand");
  return Buffer.from(
    `<svg width="${IMAGE_SIZE}" height="${IMAGE_SIZE}" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#101915" stop-opacity="0"/><stop offset="1" stop-color="#101915" stop-opacity=".88"/></linearGradient></defs><rect y="730" width="${IMAGE_SIZE}" height="294" fill="url(#shade)"/><circle cx="92" cy="890" r="44" fill="${accent}"/><text x="160" y="883" fill="#ffffff" font-family="Arial,sans-serif" font-size="24" font-weight="700" letter-spacing="3">MADE FOR</text><text x="160" y="927" fill="#ffffff" font-family="Arial,sans-serif" font-size="40" font-weight="700">${name}</text><rect x="160" y="950" width="100" height="5" rx="2.5" fill="${accent}"/></svg>`,
    "utf8",
  );
}

async function loadBrandLogo(brand) {
  const imageData = brand.logo?.imageData;
  if (!imageData) return null;
  const source = Buffer.isBuffer(imageData) ? imageData : Buffer.from(imageData.buffer || imageData);
  return sharp(source, { limitInputPixels: 16_000_000 })
    .resize(88, 88, { fit: "contain", background: "#ffffff" })
    .png()
    .toBuffer();
}

async function generateImage({ brandId, ownerId, prompt, caption = "" }) {
  if (mongoose.connection.readyState !== 1) {
    throw new AppError(503, "DATABASE_UNAVAILABLE", "Image storage is currently unavailable.");
  }
  const brand = await Brand.findOne({ _id: brandId, owner: ownerId })
    .select("+logo.imageData")
    .lean();
  if (!brand) {
    throw new AppError(404, "ANALYSIS_NOT_FOUND", "Analyze a brand before generating its content.");
  }

  const colors = (brand.brandColors || []).map((color) => color.hex).filter(Boolean);
  const productsAndServices = (brand.productsAndServices || [])
    .map((item) => item.name)
    .filter(Boolean);
  const visualTheme = brand.visualTheme || {};
  const imagePrompt = [
    prompt,
    `Brand: ${brand.businessName || "unnamed business"}.`,
    `Industry: ${brand.industry || "not specified"}.`,
    `Products and services: ${productsAndServices.join(", ") || "not identified"}.`,
    `Target audience: ${brand.targetAudience?.summary || "not identified"}.`,
    `Visual direction: ${visualTheme.summary || "use a polished, cohesive commercial style"}.`,
    `Visual moods: ${(visualTheme.moods || []).join(", ") || "not specified"}.`,
    `Visual styles: ${(visualTheme.styles || []).join(", ") || "not specified"}.`,
    `Imagery notes: ${visualTheme.imageryNotes || "not specified"}.`,
    `Brand colors: ${colors.join(", ") || "use a refined neutral palette"}.`,
    "Create a polished square social media campaign background. Do not include lettering, words, watermarks, or logos; BrandAI applies the exact brand name and logo as a final overlay.",
  ].join("\n");
  let background;
  let usedLocalRenderer = false;
  if (aiService.isConfigured()) {
    try {
      background = await aiService.generateImageBackground(imagePrompt);
    } catch (error) {
      console.warn("OpenAI image generation failed; using the local branded image renderer.", {
        status: error.status,
        code: error.code,
      });
    }
  }
  if (!background) {
    usedLocalRenderer = true;
    background = await sharp(createLocalBackground(brand), {
      limitInputPixels: 16_000_000,
    })
      .resize(IMAGE_SIZE, IMAGE_SIZE)
      .png()
      .toBuffer();
  }
  const logo = await loadBrandLogo(brand);

  const layers = [{ input: createOverlaySvg(brand, brandAccent(brand)), top: 0, left: 0 }];
  if (logo) layers.push({ input: logo, top: 846, left: 48 });
  const imageData = await sharp(background, { limitInputPixels: 16_000_000 })
    .resize(IMAGE_SIZE, IMAGE_SIZE, { fit: "cover" })
    .composite(layers)
    .png()
    .toBuffer();

  const image = await GeneratedImage.create({
    owner: ownerId,
    brand: brand._id,
    caption: caption || prompt,
    prompt,
    contentType: "image/png",
    imageData,
    model: usedLocalRenderer
      ? "brandai-local"
      : process.env.OPENAI_IMAGE_MODEL || "gpt-image-2",
  });

  return {
    id: String(image._id),
    caption: image.caption,
    imageUrl: `/api/images/${image._id}`,
    downloadUrl: `/api/images/${image._id}?download=true`,
    logoApplied: Boolean(logo),
    createdAt: image.createdAt,
  };
}

async function getImage(id, ownerId) {
  if (mongoose.connection.readyState !== 1) {
    throw new AppError(503, "DATABASE_UNAVAILABLE", "Image storage is currently unavailable.");
  }
  const image = await GeneratedImage.findOne({ _id: id, owner: ownerId })
    .select("+imageData")
    .lean();
  if (!image) throw new AppError(404, "IMAGE_NOT_FOUND", "No generated image was found for this ID.");
  return image;
}

module.exports = { generateImage, getImage };
