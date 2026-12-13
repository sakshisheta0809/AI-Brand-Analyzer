const asyncHandler = require("../utils/asyncHandler");
const imageService = require("../services/imageService");

const generateImage = asyncHandler(async (req, res) => {
  const result = await imageService.generateImage({ ...req.body, ownerId: req.user._id });
  res.status(201).json({ data: result });
});

const getImage = asyncHandler(async (req, res) => {
  const image = await imageService.getImage(req.params.id, req.user._id);
  const isDownload = req.query.download === "true";
  res.setHeader("Content-Type", image.contentType);
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (isDownload) {
    res.setHeader("Content-Disposition", `attachment; filename="brandai-${image._id}.png"`);
  }
  res.send(image.imageData);
});

module.exports = { generateImage, getImage };
