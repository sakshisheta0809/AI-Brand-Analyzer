const asyncHandler = require("../utils/asyncHandler");
const chatService = require("../services/chatService");

const sendMessage = asyncHandler(async (req, res) => {
  const result = await chatService.sendMessage(req.body, req.user._id);
  res.status(201).json({ data: result });
});

module.exports = { sendMessage };
