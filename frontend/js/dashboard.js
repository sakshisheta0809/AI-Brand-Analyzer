const dashboardStatus = document.getElementById("dashboardStatus");
const analysisRows = document.getElementById("analysisRows");

function setDashboardStatus(message, isError = false) {
  dashboardStatus.textContent = message;
  dashboardStatus.classList.toggle("is-error", isError);
  dashboardStatus.hidden = !message;
}

function appendCell(row, value) {
  const cell = document.createElement("td");
  cell.textContent = value || "Not identified";
  row.append(cell);
  return cell;
}

function formatDate(value, options = { month: "short", day: "numeric", year: "numeric" }) {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toLocaleDateString(undefined, options) : "—";
}

function renderRecentAnalyses(analyses) {
  analysisRows.replaceChildren();
  if (!analyses.length) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 4;
    cell.textContent = "No saved analyses yet. Analyze a public website to get started.";
    row.append(cell);
    analysisRows.append(row);
    return;
  }

  for (const analysis of analyses.slice(0, 8)) {
    const row = document.createElement("tr");
    const brandCell = document.createElement("td");
    const brandDetails = document.createElement("div");
    const initial = document.createElement("span");
    const name = document.createElement("strong");
    brandDetails.className = "brand-cell";
    initial.className = "brand-logo lime";
    initial.textContent = (analysis.businessName || "?").trim().charAt(0).toUpperCase() || "?";
    name.textContent = analysis.businessName || "Unnamed business";
    brandDetails.append(initial, name);
    brandCell.append(brandDetails);
    row.append(brandCell);
    appendCell(row, analysis.industry);

    const websiteCell = document.createElement("td");
    const websiteLink = document.createElement("a");
    websiteLink.href = analysis.websiteUrl;
    websiteLink.target = "_blank";
    websiteLink.rel = "noopener noreferrer";
    websiteLink.textContent = new URL(analysis.websiteUrl).hostname;
    websiteCell.append(websiteLink);
    row.append(websiteCell);
    const actionsCell = appendCell(row, "");
    actionsCell.classList.add("analysis-date-cell");
    const date = document.createElement("span");
    date.className = "analysis-date";
    date.textContent = formatDate(analysis.createdAt, { month: "short", day: "numeric" });
    const actions = document.createElement("div");
    actions.className = "analysis-row-actions";

    const showLink = document.createElement("a");
    showLink.className = "analysis-row-action is-show";
    showLink.href = `analyzer.html?id=${encodeURIComponent(analysis._id)}`;
    showLink.title = "Show profile";
    showLink.setAttribute("aria-label", `Show ${analysis.businessName || "brand"} profile`);
    const showIcon = document.createElement("i");
    showIcon.className = "bi bi-eye";
    showLink.append(showIcon);

    const deleteButton = document.createElement("button");
    deleteButton.className = "analysis-row-action is-delete";
    deleteButton.type = "button";
    deleteButton.dataset.deleteAnalysisId = analysis._id;
    deleteButton.dataset.businessName = analysis.businessName || "this brand";
    deleteButton.title = "Delete profile";
    deleteButton.setAttribute("aria-label", `Delete ${analysis.businessName || "brand"} profile`);
    const deleteIcon = document.createElement("i");
    deleteIcon.className = "bi bi-trash3";
    deleteButton.append(deleteIcon);

    actions.append(showLink, deleteButton);
    actionsCell.replaceChildren(date, actions);
    analysisRows.append(row);
  }
}

function renderLatestProfile(analysis) {
  const name = document.getElementById("profileName");
  const description = document.getElementById("profileDescription");
  const url = document.getElementById("profileUrl");
  const logo = document.getElementById("profileLogo");
  const initial = document.getElementById("profileInitial");
  const industry = document.getElementById("profileIndustry");
  const date = document.getElementById("profileDate");
  const colors = document.getElementById("profileColors");
  const productCount = document.getElementById("profileProductCount");
  const profileLink = document.getElementById("profileLink");

  colors.replaceChildren();
  if (!analysis) {
    name.textContent = "No brand analyzed yet";
    description.textContent = "Analyze a public website to build your first brand profile.";
    url.hidden = true;
    logo.hidden = true;
    initial.hidden = false;
    initial.textContent = "—";
    industry.textContent = "No profile";
    date.textContent = "Saved profile details";
    productCount.textContent = "—";
    profileLink.href = "analyzer.html";
    profileLink.textContent = "Analyze a brand";
    return;
  }

  name.textContent = analysis.businessName || "Unnamed business";
  description.textContent = analysis.description || "No business description was found on the website.";
  url.href = analysis.websiteUrl;
  url.textContent = new URL(analysis.websiteUrl).hostname;
  url.hidden = false;
  industry.textContent = analysis.industry || "Industry not found";
  date.textContent = `Analyzed ${formatDate(analysis.createdAt)}`;
  productCount.textContent = new Intl.NumberFormat().format(analysis.productsAndServices?.length || 0);
  profileLink.href = `analyzer.html?id=${encodeURIComponent(analysis._id)}`;
  profileLink.textContent = "View profile";

  if (analysis.logo?.hasImage) {
    logo.crossOrigin = "use-credentials";
    logo.src = `${window.BrandAIAPI.baseUrl}/analyzer/${encodeURIComponent(analysis._id)}/logo`;
    logo.alt = analysis.logo.altText || `${name.textContent} logo`;
    logo.onerror = () => {
      logo.hidden = true;
      initial.hidden = false;
      initial.textContent = (analysis.businessName || "?").trim().charAt(0).toUpperCase() || "?";
    };
    logo.hidden = false;
    initial.hidden = true;
  } else {
    logo.hidden = true;
    initial.hidden = false;
    initial.textContent = (analysis.businessName || "?").trim().charAt(0).toUpperCase() || "?";
  }

  for (const color of analysis.brandColors || []) {
    if (!/^#[0-9A-F]{3,4}(?:[0-9A-F]{3,4})?$/i.test(color.hex || "")) continue;
    const chip = document.createElement("span");
    chip.className = "brand-color-chip";
    chip.title = color.hex;
    chip.setAttribute("aria-label", `Brand color ${color.hex}`);
    chip.style.backgroundColor = color.hex;
    colors.append(chip);
  }
  if (!colors.childElementCount) {
    const noColors = document.createElement("span");
    noColors.textContent = "No colors detected";
    colors.append(noColors);
  }
}

function renderActivityChart(activity) {
  const today = new Date();
  const activityByDate = new Map(activity.map((item) => [item.date, item.count]));
  const days = [];

  for (let offset = 6; offset >= 0; offset -= 1) {
    const date = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - offset));
    const key = date.toISOString().slice(0, 10);
    days.push({
      key,
      label: new Intl.DateTimeFormat(undefined, { weekday: "short", timeZone: "UTC" }).format(date),
      count: activityByDate.get(key) || 0,
    });
  }

  const total = days.reduce((sum, day) => sum + day.count, 0);
  const chartEmptyState = document.getElementById("chartEmptyState");
  const line = document.getElementById("chartLine");
  const fill = document.getElementById("chartFill");
  const max = Math.max(1, ...days.map((day) => day.count));
  const yAxisValues = total
    ? [max, Math.ceil(max * 0.75), Math.ceil(max * 0.5), Math.ceil(max * 0.25), 0]
    : [0, 0, 0, 0, 0];
  const points = days.map((day, index) => {
    const x = Math.round((700 * index) / (days.length - 1));
    const y = Math.round(215 - (day.count / max) * 170);
    return `${x},${y}`;
  });

  line.setAttribute("d", total ? `M${points.join(" L")}` : "");
  fill.setAttribute("d", total ? `M0,240 L${points.join(" L")} L700,240 Z` : "");
  chartEmptyState.hidden = total > 0;
  chartEmptyState.textContent = total
    ? ""
    : "No analyses saved in the last seven days.";
  document.getElementById("chartSummary").textContent =
    `${new Intl.NumberFormat().format(total)} ${total === 1 ? "analysis" : "analyses"} this week`;
  document.getElementById("chartYAxis").replaceChildren(
    ...yAxisValues.map((value) => {
      const label = document.createElement("span");
      label.textContent = String(value);
      return label;
    }),
  );
  document.getElementById("chartXAxis").replaceChildren(
    ...days.map((day) => {
      const label = document.createElement("span");
      label.textContent = day.label;
      return label;
    }),
  );
}

async function loadDashboard() {
  if (!window.BrandAIAPI) {
    setDashboardStatus("The API client is unavailable. Reload the page after checking the frontend scripts.", true);
    return;
  }

  try {
    const [statsResponse, analysesResponse] = await Promise.all([
      window.BrandAIAPI.request("/analyzer/stats"),
      window.BrandAIAPI.request("/analyzer?limit=50"),
    ]);
    const stats = statsResponse.data;
    const analyses = analysesResponse.data;
    document.getElementById("totalAnalyses").textContent =
      new Intl.NumberFormat().format(stats.totalBrands);
    document.getElementById("productsCount").textContent =
      new Intl.NumberFormat().format(stats.productsAndServices);
    document.getElementById("competitorsCount").textContent =
      new Intl.NumberFormat().format(stats.competitorSuggestions);
    document.getElementById("latestAnalysisDate").textContent = formatDate(
      stats.latestCreatedAt,
      { month: "short", day: "numeric" },
    );
    renderRecentAnalyses(analyses);
    renderLatestProfile(analyses[0]);
    renderActivityChart(stats.activity || []);
    setDashboardStatus("");
    return true;
  } catch (error) {
    setDashboardStatus(`Could not load saved brand data: ${error.message}`, true);
    return false;
  }
}

analysisRows.addEventListener("click", async (event) => {
  const button = event.target instanceof Element
    ? event.target.closest("[data-delete-analysis-id]")
    : null;
  if (!button) return;

  const brandName = button.dataset.businessName || "this brand";
  if (!window.confirm(`Delete the ${brandName} profile? This cannot be undone.`)) return;

  button.disabled = true;
  setDashboardStatus(`Deleting ${brandName} profile…`);
  try {
    await window.BrandAIAPI.request(
      `/analyzer/${encodeURIComponent(button.dataset.deleteAnalysisId)}`,
      { method: "DELETE" },
    );
    if (await loadDashboard()) setDashboardStatus(`${brandName} profile deleted.`);
  } catch (error) {
    button.disabled = false;
    setDashboardStatus(`Could not delete ${brandName}: ${error.message}`, true);
  }
});

window.BrandAIAuth.ready.then((user) => {
  if (user) loadDashboard();
});
