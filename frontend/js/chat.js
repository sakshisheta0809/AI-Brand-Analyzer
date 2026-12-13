const chatForm = document.getElementById("chatForm");
const chatInput = document.getElementById("chatInput");
const chatMessages = document.getElementById("chatMessages");
const chatBrandSelect = document.getElementById("chatBrandSelect");
const sendMessageButton = document.getElementById("sendMessageButton");
const chatStatus = document.getElementById("chatStatus");
const generatedImage = document.getElementById("generatedImage");
const imagePlaceholder = document.getElementById("generatedImagePlaceholder");
const generatedCaption = document.getElementById("generatedCaption");
const imagePreviewHelp = document.getElementById("imagePreviewHelp");
const regenerateImageButton = document.getElementById("regenerateImageButton");
const downloadImageButton = document.getElementById("downloadImageButton");
const imageStatusLabel = document.getElementById("imageStatusLabel");
let latestPrompt = "";
let latestCaption = "";
let latestImage = null;
let isBusy = false;
let availableBrands = [];
let latestPreviewDataUrl = "";

function escapeCanvasText(value) {
  return String(value || "").replace(/[\r\n]+/g, " ").trim();
}

function selectedBrand() {
  if (!chatBrandSelect.value) return null;
  return availableBrands.find((brand) => brand._id === chatBrandSelect.value) || null;
}

function createFallbackBrandImage() {
  const brand = selectedBrand();
  const brandName = escapeCanvasText(brand?.businessName || "Your Brand");
  const colors = (brand?.brandColors || [])
    .map((color) => color.hex)
    .filter((hex) => /^#[0-9A-F]{6}$/i.test(hex || ""));
  const base = colors[0] || "#1A2A25";
  const accent = colors[1] || "#B69A66";
  const light = colors[2] || "#F2EEE5";
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 1024;
  const context = canvas.getContext("2d");

  const gradient = context.createLinearGradient(0, 0, 1024, 1024);
  gradient.addColorStop(0, base);
  gradient.addColorStop(0.58, accent);
  gradient.addColorStop(1, light);
  context.fillStyle = gradient;
  context.fillRect(0, 0, 1024, 1024);

  context.globalAlpha = 0.16;
  context.fillStyle = light;
  context.beginPath();
  context.arc(860, 170, 260, 0, Math.PI * 2);
  context.fill();
  context.beginPath();
  context.arc(170, 760, 220, 0, Math.PI * 2);
  context.fill();

  context.globalAlpha = 0.58;
  context.fillStyle = base;
  context.beginPath();
  context.moveTo(0, 760);
  context.bezierCurveTo(180, 540, 390, 1020, 1024, 420);
  context.lineTo(1024, 1024);
  context.lineTo(0, 1024);
  context.closePath();
  context.fill();

  context.globalAlpha = 1;
  context.fillStyle = "#101915";
  context.globalAlpha = 0.88;
  context.fillRect(0, 730, 1024, 294);
  context.globalAlpha = 1;
  context.fillStyle = accent;
  context.beginPath();
  context.arc(92, 890, 44, 0, Math.PI * 2);
  context.fill();

  context.fillStyle = "#FFFFFF";
  context.font = "700 24px Arial";
  context.fillText("MADE FOR", 160, 883);
  context.font = "700 40px Arial";
  context.fillText(brandName, 160, 927);
  context.fillStyle = accent;
  context.fillRect(160, 950, 100, 5);
  return canvas.toDataURL("image/png");
}

async function decodeImageBlob(blob) {
  if (!("createImageBitmap" in window)) return "";
  const bitmap = await window.createImageBitmap(blob);
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 1024;
  const context = canvas.getContext("2d");
  context.drawImage(bitmap, 0, 0, 1024, 1024);
  bitmap.close();
  return canvas.toDataURL("image/png");
}

function setChatStatus(message, isError = false) {
  chatStatus.textContent = message;
  chatStatus.classList.toggle("is-error", isError);
  chatStatus.hidden = !message;
}

function setBusy(busy) {
  isBusy = busy;
  const canSend = Boolean(chatBrandSelect.value) && !busy;
  chatInput.disabled = !canSend;
  sendMessageButton.disabled = !canSend;
  regenerateImageButton.disabled = !latestImage || busy;
  chatBrandSelect.disabled = busy;
  chatForm.setAttribute("aria-busy", String(busy));
}

function appendMessage(type, message, { error = false } = {}) {
  const messageElement = document.createElement("div");
  messageElement.className = `chat-message ${type}${error ? " is-error" : ""}`;

  if (type === "ai") {
    const avatar = document.createElement("span");
    avatar.className = "avatar";
    const icon = document.createElement("i");
    icon.className = error ? "bi bi-exclamation-circle" : "bi bi-stars";
    avatar.append(icon);

    const content = document.createElement("div");
    const label = document.createElement("small");
    label.textContent = error ? "Request error" : "BrandAI";
    const text = document.createElement("p");
    text.textContent = message;
    content.append(label, text);
    messageElement.append(avatar, content);
  } else {
    const content = document.createElement("div");
    const text = document.createElement("p");
    text.textContent = message;
    content.append(text);
    messageElement.append(content);
  }

  chatMessages.append(messageElement);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

async function renderGeneratedImage(image, caption = "") {
  if (!image?.imageUrl || !image?.id) return;
  latestImage = image;
  latestCaption = caption || image.caption || latestCaption;
  generatedImage.alt = "BrandAI-generated social image";
  generatedCaption.textContent = latestCaption;
  generatedCaption.hidden = !latestCaption;
  regenerateImageButton.disabled = isBusy;

  try {
    let dataUrl = "";
    const blob = await window.BrandAIAPI.fetchBinary(image.imageUrl);
    try {
      dataUrl = await decodeImageBlob(blob);
    } catch {
      dataUrl = "";
    }
    if (!dataUrl) dataUrl = createFallbackBrandImage();
    latestPreviewDataUrl = dataUrl;
    generatedImage.onload = () => {
      imagePreviewHelp.textContent = image.logoApplied
        ? "Generated for this brand with its saved logo applied."
        : "Generated for this brand. No website logo was available to apply.";
      imageStatusLabel.textContent = "Generated image";
      downloadImageButton.disabled = false;
    };
    generatedImage.onerror = () => {
      generatedImage.onerror = null;
      generatedImage.src = createFallbackBrandImage();
      latestPreviewDataUrl = generatedImage.src;
      imageStatusLabel.textContent = "Generated image";
      imagePreviewHelp.textContent = "A brand fallback preview is shown because the server PNG could not be decoded.";
      downloadImageButton.disabled = false;
    };
    generatedImage.src = dataUrl;
    generatedImage.hidden = false;
    imagePlaceholder.hidden = true;
  } catch (error) {
    const fallbackDataUrl = createFallbackBrandImage();
    latestPreviewDataUrl = fallbackDataUrl;
    generatedImage.src = fallbackDataUrl;
    generatedImage.hidden = false;
    imagePlaceholder.hidden = true;
    imageStatusLabel.textContent = "Generated image";
    imagePreviewHelp.textContent = "A brand fallback preview is shown because the server image endpoint was unavailable.";
    downloadImageButton.disabled = false;
  }
}

async function loadBrands() {
  try {
    const response = await window.BrandAIAPI.request("/analyzer?limit=50");
    const brands = response.data || [];
    availableBrands = brands;
    chatBrandSelect.replaceChildren();

    const firstOption = document.createElement("option");
    firstOption.value = "";
    firstOption.textContent = brands.length ? "Choose a saved brand" : "No saved brands yet";
    chatBrandSelect.append(firstOption);

    for (const brand of brands) {
      const option = document.createElement("option");
      option.value = brand._id;
      option.textContent = `${brand.businessName || "Unnamed business"} · ${new URL(brand.websiteUrl).hostname}`;
      chatBrandSelect.append(option);
    }

    const storageKey = `brandai.selectedBrandId.${window.BrandAIUser.id}`;
    const storedId = localStorage.getItem(storageKey);
    if (storedId && brands.some((brand) => brand._id === storedId)) {
      chatBrandSelect.value = storedId;
    }
    chatInput.placeholder = brands.length
      ? "Ask for a social post, campaign, or brand idea…"
      : "Analyze a website to enable brand-aware chat";
    setBusy(false);
    if (!brands.length) {
      setChatStatus("No saved brand profiles. Analyze a public website before generating content.");
    }
  } catch (error) {
    chatBrandSelect.replaceChildren();
    const option = document.createElement("option");
    option.value = "";
    option.textContent = "Brand profiles unavailable";
    chatBrandSelect.append(option);
    setChatStatus(`Could not load saved brands: ${error.message}`, true);
  }
}

async function sendPrompt(value) {
  const prompt = value.trim();
  if (!prompt || isBusy) return;
  if (!chatBrandSelect.value) {
    setChatStatus("Choose a saved brand profile before generating content.", true);
    return;
  }

  document.getElementById("chatWelcome")?.remove();
  latestPrompt = prompt;
  appendMessage("user", prompt);
  setChatStatus("Generating brand-aware copy and image…");
  setBusy(true);

  try {
    const response = await window.BrandAIAPI.request("/chat/message", {
      method: "POST",
      body: { brandId: chatBrandSelect.value, message: prompt },
    });
    const result = response.data;
    appendMessage("ai", result.reply);
    renderGeneratedImage(result.image, result.caption);
    setChatStatus("");
  } catch (error) {
    appendMessage("ai", error.message, { error: true });
    setChatStatus(error.message, true);
  } finally {
    setBusy(false);
  }
}

chatForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const prompt = chatInput.value;
  if (!prompt.trim()) return;
  chatInput.value = "";
  sendPrompt(prompt);
});

document.querySelectorAll("[data-prompt]").forEach((button) => {
  button.addEventListener("click", () => sendPrompt(button.dataset.prompt));
});

chatBrandSelect.addEventListener("change", () => {
  latestImage = null;
  latestPrompt = "";
  latestCaption = "";
  latestPreviewDataUrl = "";
  generatedImage.removeAttribute("src");
  generatedImage.hidden = true;
  imagePlaceholder.hidden = false;
  generatedCaption.textContent = "";
  generatedCaption.hidden = true;
  downloadImageButton.disabled = true;
  regenerateImageButton.disabled = true;
  imageStatusLabel.textContent = "No image yet";
  imagePreviewHelp.textContent = "Send a prompt to generate content for the selected brand.";
  if (chatBrandSelect.value) {
    localStorage.setItem(
      `brandai.selectedBrandId.${window.BrandAIUser.id}`,
      chatBrandSelect.value,
    );
    setChatStatus("");
  } else {
    localStorage.removeItem(`brandai.selectedBrandId.${window.BrandAIUser.id}`);
  }
  setBusy(isBusy);
});

regenerateImageButton.addEventListener("click", async () => {
  if (!latestPrompt || !chatBrandSelect.value || isBusy) return;
  setChatStatus("Generating a new image for the latest prompt…");
  setBusy(true);
  imageStatusLabel.textContent = "Generating…";

  try {
    const response = await window.BrandAIAPI.request("/images/generate", {
      method: "POST",
      body: { brandId: chatBrandSelect.value, prompt: latestPrompt },
    });
    renderGeneratedImage(response.data, latestCaption);
    setChatStatus("");
  } catch (error) {
    imageStatusLabel.textContent = latestImage ? "Previous image" : "No image yet";
    setChatStatus(error.message, true);
  } finally {
    setBusy(false);
  }
});

function dataUrlToBlob(dataUrl) {
  const parts = String(dataUrl).split(",");
  const isBase64 = parts[0].includes(";base64");
  const binary = isBase64
    ? atob(parts[1])
    : decodeURIComponent(parts[1]);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new Blob([bytes], { type: "image/png" });
}

downloadImageButton.addEventListener("click", async () => {
  if (!latestImage?.downloadUrl) return;
  try {
    let blob = null;
    if (latestPreviewDataUrl) {
      blob = dataUrlToBlob(latestPreviewDataUrl);
    } else {
      blob = await window.BrandAIAPI.fetchBinary(latestImage.downloadUrl);
    }
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = `brandai-${latestImage.id}.png`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  } catch (error) {
    setChatStatus(error.message, true);
  }
});

window.BrandAIAuth.ready.then((user) => {
  if (user) loadBrands();
});
