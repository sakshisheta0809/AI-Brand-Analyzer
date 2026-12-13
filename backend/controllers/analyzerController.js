const asyncHandler = require("../utils/asyncHandler");
const brandService = require("../services/brandService");

const analyzeBrand = asyncHandler(async (req, res) => {
  const result = await brandService.analyzeBrand(req.body, req.user._id);
  res.status(201).json({ data: result });
});

const listAnalyses = asyncHandler(async (req, res) => {
  const limit = req.query.limit ? Number(req.query.limit) : 20;
  const result = await brandService.listBrandAnalyses(limit, req.user._id);
  res.json({ data: result.analyses, meta: { total: result.total } });
});

const getDashboardStats = asyncHandler(async (req, res) => {
  const stats = await brandService.getDashboardStats(req.user._id);
  res.json({ data: stats });
});

const getAnalysis = asyncHandler(async (req, res) => {
  const analysis = await brandService.getBrandAnalysis(req.params.id, req.user._id);
  res.json({ data: analysis });
});

const deleteAnalysis = asyncHandler(async (req, res) => {
  await brandService.deleteBrandAnalysis(req.params.id, req.user._id);
  res.status(204).end();
});

const getLogo = asyncHandler(async (req, res) => {
  const logo = await brandService.getBrandLogo(req.params.id, req.user._id);
  res.setHeader("Content-Type", logo.contentType);
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.send(logo.imageData);
});

module.exports = {
  analyzeBrand,
  listAnalyses,
  getDashboardStats,
  getAnalysis,
  deleteAnalysis,
  getLogo,
};
