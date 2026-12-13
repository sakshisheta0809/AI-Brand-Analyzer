const analyzerForm = document.getElementById("analyzerForm");
const analyzerStatus = document.getElementById("analyzerStatus");
const analyzeButton = document.getElementById("analyzeButton");
const query = new URLSearchParams(window.location.search);
const requestedProfileId = query.get("id");
const requestedWebsite = query.get("website");

function setAnalyzerStatus(message, isError = false) {
  analyzerStatus.textContent = message;
  analyzerStatus.classList.toggle("is-error", isError);
  analyzerStatus.hidden = !message;
}

function setText(id, value, fallback = "Not identified") {
  document.getElementById(id).textContent = value || fallback;
}

function appendListItems(list, values, emptyMessage, renderItem) {
  list.replaceChildren();
  if (!values.length) {
    if (!emptyMessage) return;
    const item = document.createElement("li");
    item.textContent = emptyMessage;
    list.append(item);
    return;
  }
  for (const value of values) list.append(renderItem(value));
}

function addTag(container, text) {
  const tag = document.createElement("span");
  tag.textContent = text;
  container.append(tag);
}

function safeWebsiteHost(value) {
  try {
    return new URL(value).hostname;
  } catch {
    return value || "";
  }
}

function renderBrandProfile(profile) {
  const state = document.getElementById("analysisState");
  state.classList.remove("is-error");
  state.replaceChildren();
  const stateIcon = document.createElement("i");
  stateIcon.className = "bi bi-check-circle";
  state.append(stateIcon, document.createTextNode(" Profile saved"));
  const enrichmentStatus = profile.extractionMetadata?.aiEnrichmentStatus;
  document.getElementById("analysisProgressText").textContent =
    enrichmentStatus === "complete"
      ? "Website details were extracted and AI enrichment completed."
      : enrichmentStatus === "failed"
        ? "Website details were saved, but AI enrichment failed. Review the analysis notes below."
        : "Website evidence was extracted and saved locally.";

  setText("businessNameValue", profile.businessName, "Business name not found");
  setText("industryValue", profile.industry, "Industry not found");
  setText("descriptionValue", profile.description, "No description found on the website.");
  setText("headingFont", profile.typography?.headingFont);
  setText("bodyFont", profile.typography?.bodyFont);
  setText("typographyNotes", profile.typography?.notes, "No additional typography notes.");

  const websiteLink = document.getElementById("analysisWebsite");
  websiteLink.href = profile.websiteUrl;
  websiteLink.textContent = safeWebsiteHost(profile.websiteUrl);
  websiteLink.hidden = !profile.websiteUrl;
  document.getElementById("websiteValue").hidden = Boolean(profile.websiteUrl);

  const logo = document.getElementById("analysisLogo");
  const logoPlaceholder = document.getElementById("logoPlaceholder");
  if (profile.logo?.hasImage && profile._id) {
    logo.crossOrigin = "use-credentials";
    logo.src = `${window.BrandAIAPI.baseUrl}/analyzer/${encodeURIComponent(profile._id)}/logo`;
    logo.alt = profile.logo.altText || `${profile.businessName || "Brand"} logo`;
    logo.onerror = () => {
      logo.hidden = true;
      logo.removeAttribute("src");
      logoPlaceholder.hidden = false;
      logoPlaceholder.replaceChildren();
      const icon = document.createElement("i");
      icon.className = "bi bi-image";
      const message = document.createElement("span");
      message.textContent = "The saved logo could not be loaded.";
      logoPlaceholder.append(icon, message);
    };
    logo.hidden = false;
    logoPlaceholder.hidden = true;
  } else {
    logo.removeAttribute("src");
    logo.hidden = true;
    logoPlaceholder.hidden = false;
    logoPlaceholder.replaceChildren();
    const icon = document.createElement("i");
    icon.className = "bi bi-image";
    const message = document.createElement("span");
    message.textContent = "No website logo detected.";
    logoPlaceholder.append(icon, message);
  }

  const palette = document.getElementById("brandPalette");
  palette.replaceChildren();
  const validColors = (profile.brandColors || []).filter((color) =>
    /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(color.hex || ""),
  );
  for (const color of validColors) {
    const chip = document.createElement("span");
    chip.className = "analysis-color-chip";
    chip.style.backgroundColor = color.hex;
    chip.title = `${color.name || "Brand color"}: ${color.hex}`;
    chip.setAttribute("aria-label", chip.title);
    palette.append(chip);
  }
  document.getElementById("paletteDescription").textContent = validColors.length
    ? `${validColors.length} color${validColors.length === 1 ? "" : "s"} extracted from the website.`
    : "No color palette could be extracted from the website.";

  appendListItems(
    document.getElementById("productList"),
    profile.productsAndServices || [],
    "No products or services were found.",
    (product) => {
      const item = document.createElement("li");
      const name = document.createElement("strong");
      name.textContent = product.name || "Unnamed item";
      item.append(name);
      if (product.category) item.append(document.createTextNode(` · ${product.category}`));
      if (product.description) {
        const description = document.createElement("small");
        description.textContent = product.description;
        item.append(description);
      }
      return item;
    },
  );

  const audience = profile.targetAudience;
  setText("audienceSummary", audience?.summary, "No audience information was found.");
  const audienceDetails = [
    ...(audience?.demographics?.ageRange ? [`Age range: ${audience.demographics.ageRange}`] : []),
    ...(audience?.demographics?.locations || []).map((value) => `Location: ${value}`),
    ...(audience?.demographics?.occupations || []).map((value) => `Occupation: ${value}`),
    ...(audience?.interests || []).map((value) => `Interest: ${value}`),
    ...(audience?.painPoints || []).map((value) => `Need: ${value}`),
  ];
  appendListItems(
    document.getElementById("audienceDetails"),
    audienceDetails,
    audience ? "No additional audience details were identified." : "",
    (value) => {
      const item = document.createElement("li");
      item.textContent = value;
      return item;
    },
  );

  const theme = profile.visualTheme;
  setText("visualThemeSummary", theme?.summary, "No visual theme information was identified.");
  const themeTags = document.getElementById("visualThemeTags");
  themeTags.replaceChildren();
  for (const value of [...(theme?.moods || []), ...(theme?.styles || [])]) addTag(themeTags, value);
  if (theme?.imageryNotes) addTag(themeTags, theme.imageryNotes);
  if (!themeTags.childElementCount) addTag(themeTags, "No theme tags available");

  appendListItems(
    document.getElementById("competitorList"),
    profile.competitors || [],
    "No competitors were identified from available evidence.",
    (competitor) => {
      const item = document.createElement("li");
      const name = document.createElement("strong");
      name.textContent = competitor.businessName || "Unnamed competitor";
      if (competitor.websiteUrl) {
        const link = document.createElement("a");
        link.href = competitor.websiteUrl;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.append(name);
        item.append(link);
      } else {
        item.append(name);
      }
      const source = document.createElement("small");
      source.textContent = competitor.isAiSuggested ? "AI suggestion" : "Website structured data";
      item.append(source);
      if (competitor.description) {
        const description = document.createElement("small");
        description.textContent = competitor.description;
        item.append(description);
      }
      return item;
    },
  );

  const warnings = profile.extractionMetadata?.warnings || [];
  const warningPanel = document.getElementById("analysisWarnings");
  const warningList = document.getElementById("analysisWarningList");
  warningList.replaceChildren();
  for (const warning of warnings.filter((item) =>
    !["AI_PROVIDER_NOT_CONFIGURED", "AI_ENRICHMENT_FAILED"].includes(item.code),
  )) {
    const item = document.createElement("li");
    item.textContent = warning.message;
    warningList.append(item);
  }
  warningPanel.hidden = warnings.length === 0;
  setAnalyzerStatus("");
}

async function loadProfile(id) {
  try {
    setAnalyzerStatus("Loading saved brand profile…");
    const response = await window.BrandAIAPI.request(`/analyzer/${encodeURIComponent(id)}`);
    renderBrandProfile(response.data);
    document.getElementById("brandName").value = response.data.businessName || "";
    document.getElementById("brandUrl").value = response.data.websiteUrl || "";
  } catch (error) {
    setAnalyzerStatus(`Could not load this saved profile: ${error.message}`, true);
  }
}

analyzerForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!analyzerForm.reportValidity()) return;

  const formData = new FormData(analyzerForm);
  const payload = {
    websiteUrl: String(formData.get("website")).trim(),
    brandName: String(formData.get("brandName") || "").trim(),
    industry: String(formData.get("industry") || "").trim(),
  };
  for (const key of Object.keys(payload)) {
    if (!payload[key]) delete payload[key];
  }

  analyzeButton.disabled = true;
  setAnalyzerStatus("Fetching the public website and extracting available brand details…");
  const analysisState = document.getElementById("analysisState");
  analysisState.classList.remove("is-error");
  analysisState.textContent = "Analyzing";
  const progressCard = document.querySelector(".analysis-progress-card");
  progressCard.setAttribute("aria-busy", "true");
  document.getElementById("analysisProgressText").textContent =
    "The website is being fetched and its publicly available brand details are being extracted.";

  try {
    const response = await window.BrandAIAPI.request("/analyzer/analyze", {
      method: "POST",
      body: payload,
    });
    renderBrandProfile(response.data);
    if (response.data._id) {
      history.replaceState(null, "", `analyzer.html?id=${encodeURIComponent(response.data._id)}`);
    }
  } catch (error) {
    analysisState.classList.add("is-error");
    analysisState.textContent = "Analysis unavailable";
    document.getElementById("analysisProgressText").textContent =
      "No profile was saved. Review the error message and try again.";
    setAnalyzerStatus(error.message, true);
  } finally {
    progressCard.removeAttribute("aria-busy");
    analyzeButton.disabled = false;
  }
});

if (requestedWebsite) document.getElementById("brandUrl").value = requestedWebsite;
window.BrandAIAuth.ready.then((user) => {
  if (user && requestedProfileId) loadProfile(requestedProfileId);
});
