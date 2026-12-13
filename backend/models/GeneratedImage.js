const mongoose = require("mongoose");

const generatedImageSchema = new mongoose.Schema(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    brand: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Brand",
      required: true,
      index: true,
    },
    caption: { type: String, required: true, maxlength: 2200 },
    prompt: { type: String, required: true, maxlength: 1800 },
    contentType: { type: String, enum: ["image/png"], default: "image/png" },
    imageData: { type: Buffer, required: true, select: false },
    model: { type: String, required: true, maxlength: 80 },
  },
  { timestamps: true },
);

module.exports =
  mongoose.models.GeneratedImage || mongoose.model("GeneratedImage", generatedImageSchema);
