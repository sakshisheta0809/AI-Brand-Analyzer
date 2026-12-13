const mongoose = require("mongoose");
const Brand = require("../models/Brand");
const AppError = require("../utils/appError");
const aiService = require("./aiService");
const imageService = require("./imageService");

async function sendMessage({ brandId, message }, ownerId) {
  if (mongoose.connection.readyState !== 1) {
    throw new AppError(503, "DATABASE_UNAVAILABLE", "Brand storage is currently unavailable.");
  }
  const brand = await Brand.findOne({ _id: brandId, owner: ownerId }).lean();
  if (!brand) {
    throw new AppError(404, "ANALYSIS_NOT_FOUND", "Analyze a brand before starting a chat.");
  }

  const content = await aiService.generateSocialCopy({ brand, message });
  const image = await imageService.generateImage({
    brandId,
    ownerId,
    prompt: content.imagePrompt,
    caption: content.caption,
  });

  return {
    reply: content.reply,
    caption: content.caption,
    image,
  };
}

module.exports = { sendMessage };
