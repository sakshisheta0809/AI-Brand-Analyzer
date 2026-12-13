const assert = require("node:assert/strict");
const { test } = require("node:test");
const aiService = require("../services/aiService");

test("social copy works locally without an OpenAI key", async () => {
  const previousKey = process.env.OPENAI_API_KEY;
  delete process.env.OPENAI_API_KEY;

  try {
    const content = await aiService.generateSocialCopy({
      brand: {
        businessName: "Nike",
        description: "Athletic footwear and apparel.",
        productsAndServices: [{ name: "Running Shoes" }, { name: "Sportswear" }],
        brandColors: [{ hex: "#111111" }, { hex: "#FFFFFF" }],
        visualTheme: { summary: "Bold athletic and energetic" },
      },
      message: "Generate a recap post for my business",
    });

    assert.match(content.reply, /Nike/);
    assert.match(content.caption, /Nike/);
    assert.match(content.caption, /Running Shoes/);
    assert.match(content.imagePrompt, /brand colors/i);
  } finally {
    if (previousKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = previousKey;
  }
});
