const { parseDocument } = require("htmlparser2");
const sharp = require("sharp");
const { fetchPublicWebsite } = require("../utils/publicWebsiteFetcher");
const AppError = require("../utils/appError");

const MAX_STYLESHEETS = 3;
const MAX_PAGE_TEXT = 16000;

function titleCaseDomainLabel(value) {
  try {
    const hostname = new URL(value).hostname
      .replace(/^www\d*\./i, "")
      .split(".")[0];
    return hostname
      .replace(/[-_]+/g, " ")
      .replace(/\b\w/g, (letter) => letter.toUpperCase())
      .trim();
  } catch {
    return "";
  }
}

function visit(node, callback) {
  if (!node) return;
  if (node.type === "tag" || node.type === "script" || node.type === "style") callback(node);
  for (const child of node.children || []) visit(child, callback);
}

function nodeText(node, includeStyleAndScript = false) {
  if (!node) return "";
  if (node.type === "text") return node.data || "";
  if (
    !includeStyleAndScript &&
    ["script", "style", "noscript", "svg"].includes(String(node.name || "").toLowerCase())
  ) {
    return "";
  }
  return (node.children || []).map((child) => nodeText(child, includeStyleAndScript)).join(" ");
}

function extractPageText(root) {
  function collect(node, output) {
    if (!node) return;
    if (node.type === "text") {
      output.push(node.data || "");
      return;
    }

    const tag = String(node.name || "").toLowerCase();
    const role = String(node.attribs?.role || "").toLowerCase();
    if (
      ["script", "style", "noscript", "svg", "nav", "header", "footer"].includes(tag) ||
      ["navigation", "contentinfo"].includes(role)
    ) {
      return;
    }
    if (tag === "img" && node.attribs?.alt) output.push(node.attribs.alt);
    if (node.attribs?.["aria-label"]) output.push(node.attribs["aria-label"]);
    for (const child of node.children || []) collect(child, output);
  }

  const readRoots = (roots) => {
    const pieces = [];
    for (const contentRoot of roots) collect(contentRoot, pieces);
    return normalizeText(pieces.join(" "), MAX_PAGE_TEXT);
  };
  const mainContent = findElements(root, "main");
  const mainText = mainContent.length ? readRoots(mainContent) : "";
  if (mainText.length >= 100) return mainText;
  return readRoots([root]) || mainText;
}

function normalizeText(value, maxLength = 2000) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, maxLength);
}

function findElements(root, name) {
  const found = [];
  visit(root, (node) => {
    if (node.name === name) found.push(node);
  });
  return found;
}

function readMeta(root) {
  const values = new Map();
  for (const node of findElements(root, "meta")) {
    const key = String(node.attribs?.property || node.attribs?.name || "").toLowerCase();
    const content = normalizeText(node.attribs?.content, 1000);
    if (key && content && !values.has(key)) values.set(key, content);
  }
  return values;
}

function findHandoffTarget(root, currentUrl) {
  const title = normalizeText(findElements(root, "title").map((node) => nodeText(node)).join(" "), 300);
  const destination = title.match(/^redirecting to\s+([a-z0-9.-]+)/i)?.[1]?.toLowerCase();
  if (!destination) return "";

  for (const form of findElements(root, "form")) {
    try {
      const action = new URL(form.attribs?.action || "", currentUrl);
      const actionHost = action.hostname.toLowerCase();
      const titleHost = destination.replace(/^www\./, "");
      if (
        actionHost.replace(/^www\./, "") === titleHost &&
        /handoff|redirect/i.test(action.pathname)
      ) {
        return `${action.origin}/`;
      }
    } catch {
      continue;
    }
  }
  return "";
}

function schemaType(value) {
  const types = Array.isArray(value?.["@type"]) ? value["@type"] : [value?.["@type"]];
  return types.filter((item) => typeof item === "string").map((item) => item.split("/").pop());
}

function collectStructuredData(root) {
  const records = [];
  for (const script of findElements(root, "script")) {
    if (!String(script.attribs?.type || "").toLowerCase().includes("ld+json")) continue;
    try {
      const parsed = JSON.parse(nodeText(script, true));
      const pending = [parsed];
      while (pending.length) {
        const current = pending.pop();
        if (Array.isArray(current)) {
          pending.push(...current);
        } else if (current && typeof current === "object") {
          if (current["@type"]) records.push(current);
          for (const [key, child] of Object.entries(current)) {
            if (key !== "@context" && child && typeof child === "object") pending.push(child);
          }
        }
      }
    } catch {
      continue;
    }
  }
  return records;
}

function getImageUrl(value) {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return getImageUrl(value[0]);
  if (value && typeof value === "object") {
    return value.url || value.contentUrl || value["@id"] || getImageUrl(value.image);
  }
  return "";
}

function findLogoCandidates(root, organization, metadata, pageUrl) {
  const candidates = [
    getImageUrl(organization.logo),
    getImageUrl(organization.image),
  ];

  const logoImage = findElements(root, "img").find((image) =>
    /logo|brand/i.test(
      [image.attribs?.alt, image.attribs?.class, image.attribs?.id, image.attribs?.title]
        .filter(Boolean)
        .join(" "),
    ),
  );
  if (logoImage) {
    candidates.push(
      logoImage.attribs?.src ||
        logoImage.attribs?.["data-src"] ||
        logoImage.attribs?.["data-lazy-src"] ||
        "",
    );
  }

  candidates.push(metadata.get("og:image"), metadata.get("twitter:image"));
  const iconLink = findElements(root, "link").find((link) =>
    /(?:apple-touch-icon|icon)/i.test(link.attribs?.rel || ""),
  );
  if (iconLink?.attribs?.href) candidates.push(iconLink.attribs.href);

  const seen = new Set();
  return candidates
    .map((candidate) => (candidate ? absoluteHttpUrl(candidate, pageUrl) : ""))
    .filter((candidate) => {
      if (!candidate || seen.has(candidate)) return false;
      seen.add(candidate);
      return true;
    });
}

function extractDescription(root, organization, metadata) {
  const provided = normalizeText(
    organization.description || metadata.get("description") || metadata.get("og:description"),
    2000,
  );
  if (provided) return provided;

  const main = findElements(root, "main")[0] || root;
  const paragraph = findElements(main, "p")
    .map((node) => normalizeText(nodeText(node), 1000))
    .find((text) => text.length >= 40);
  return paragraph || "";
}

function selectStructuredBrand(records) {
  const organizationTypes = new Set([
    "Organization",
    "Corporation",
    "LocalBusiness",
    "Store",
    "OnlineStore",
    "ProfessionalService",
  ]);
  return records.find((record) => schemaType(record).some((type) => organizationTypes.has(type))) || {};
}

function splitOfferingList(value) {
  return String(value || "")
    .split(/[,;]|\s+(?:and|&)\s+/i)
    .map((item) => normalizeText(item.replace(/[.!?]+$/g, ""), 160))
    .filter((item) => item.length >= 3 && !/^(?:and|or|more|etc\.?)$/i.test(item));
}

function extractTextProducts(businessName, title, description) {
  const offerings = [];
  const separator = title.match(/^(.+?)\s*[:|—–-]\s*(.+)$/);
  if (
    separator &&
    separator[1].trim().toLowerCase() === businessName.trim().toLowerCase() &&
    /[,;&]|\band\b/i.test(separator[2]) &&
    !/\b(?:official|online store|homepage|home page|shop)\b/i.test(separator[2])
  ) {
    offerings.push(...splitOfferingList(separator[2]));
  }

  for (const match of description.matchAll(/\b(?:online\s+)?store\s+for\s+([^.!?]+)/gi)) {
    offerings.push(...splitOfferingList(match[1]));
  }
  for (const match of description.matchAll(/\bmenu\s+of\s+([^,.;]+)/gi)) {
    offerings.push(...splitOfferingList(match[1]));
  }

  return [...new Set(offerings.map((item) => item.toLowerCase()))]
    .map((item) => offerings.find((offering) => offering.toLowerCase() === item))
    .slice(0, 12);
}

function extractProducts(records, root, evidence = {}) {
  const seen = new Set();
  const items = [];
  const addProduct = (name, description, category) => {
    const normalizedName = normalizeText(name, 160);
    if (!normalizedName || seen.has(normalizedName.toLowerCase())) return;
    seen.add(normalizedName.toLowerCase());
    items.push({
      name: normalizedName,
      description: normalizeText(description, 1000),
      category: normalizeText(category, 100),
    });
  };

  for (const record of records) {
    if (!schemaType(record).some((type) => ["Product", "Service"].includes(type))) continue;
    addProduct(record.name, record.description, schemaType(record)[0]);
    if (items.length >= 20) break;
  }

  if (root && items.length < 20) {
    visit(root, (node) => {
      if (items.length >= 20 || node.attribs?.itemscope === undefined) return;
      const itemType = String(node.attribs?.itemtype || "")
        .split(/\s+/)
        .find((value) => /schema\.org\/(?:Product|Service)\/?$/i.test(value));
      if (!itemType) return;

      const properties = [];
      visit(node, (candidate) => properties.push(candidate));
      const readProperty = (property) => {
        const element = properties.find((candidate) =>
          String(candidate.attribs?.itemprop || "").split(/\s+/).includes(property),
        );
        if (!element) return "";
        return element.name === "meta"
          ? element.attribs?.content || ""
          : nodeText(element);
      };

      addProduct(
        readProperty("name"),
        readProperty("description"),
        itemType.match(/(Product|Service)\/?$/i)?.[1] || "",
      );
    });
  }

  for (const name of extractTextProducts(
    evidence.businessName || "",
    evidence.title || "",
    evidence.description || "",
  )) {
    if (items.length >= 20) break;
    addProduct(name, "Listed in the website title or description.", "Website text");
  }

  return items;
}

function countColors(styles) {
  const counts = new Map();
  const add = (value) => {
    let hex = value.toUpperCase();
    if (hex.length === 4 || hex.length === 5) hex = `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`;
    if (hex.length === 9) hex = hex.slice(0, 7);
    if (hex.length === 5) return;
    if (["#FFFFFF", "#000000", "#FFF", "#000"].includes(hex)) return;
    counts.set(hex, (counts.get(hex) || 0) + 1);
  };

  for (const match of styles.matchAll(/#[0-9a-f]{3,8}\b/gi)) add(match[0]);
  for (const match of styles.matchAll(/rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/gi)) {
    const channels = match.slice(1).map((channel) => Math.min(255, Number(channel)));
    add(`#${channels.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`);
  }

  return [...counts.entries()]
    .sort((left, right) => right[1] - left[1])
    .slice(0, 8)
    .map(([hex]) => ({ hex }));
}

function extractTypography(styles) {
  const variables = new Map();
  for (const match of styles.matchAll(/(?:^|[;{}])\s*(--[\w-]+)\s*:\s*([^;{}]+)/g)) {
    variables.set(match[1], normalizeText(match[2], 300));
  }

  function resolveVariables(value, resolving = new Set()) {
    return value.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*([^)]*))?\)/g, (match, name, fallback = "") => {
      if (resolving.has(name)) return fallback;
      const replacement = variables.get(name) || fallback;
      if (!replacement) return "";
      const nextResolving = new Set(resolving);
      nextResolving.add(name);
      return resolveVariables(replacement, nextResolving);
    });
  }

  const counts = new Map();
  for (const match of styles.matchAll(/(?:^|[;{}])\s*font-family\s*:\s*([^;}{]+)/gi)) {
    const resolved = resolveVariables(match[1]);
    const family = normalizeText(resolved.split(",")[0].replace(/["']/g, ""), 120);
    if (!family || /^(inherit|initial|unset|serif|sans-serif|monospace|system-ui)$/i.test(family)) continue;
    counts.set(family, (counts.get(family) || 0) + 1);
  }
  return [...counts.entries()]
    .sort((left, right) => right[1] - left[1])
    .slice(0, 3)
    .map(([font]) => font);
}

function buildVisualTheme(brandColors, typography) {
  const palette = brandColors.slice(0, 4).map(({ hex }) => hex).filter(Boolean);
  const fonts = [typography.headingFont, typography.bodyFont].filter(Boolean);
  if (!palette.length && !fonts.length) return undefined;

  const evidence = [];
  if (palette.length) evidence.push(`Website colors: ${palette.join(", ")}.`);
  if (typography.headingFont) evidence.push(`Heading typeface: ${typography.headingFont}.`);
  if (typography.bodyFont) evidence.push(`Body typeface: ${typography.bodyFont}.`);
  return {
    summary: evidence.join(" "),
    moods: [],
    styles: [],
    imageryNotes: "",
    source: "website",
  };
}

function absoluteHttpUrl(value, baseUrl) {
  try {
    const url = new URL(value, baseUrl);
    return ["http:", "https:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}

async function normalizeLogoImage(response) {
  const contentType = response.contentType.split(";")[0].trim();
  if (!contentType.startsWith("image/") && contentType !== "application/octet-stream") return null;
  const imageData = await sharp(response.bodyBuffer, { limitInputPixels: 16_000_000 })
    .resize(512, 512, { fit: "inside", withoutEnlargement: true })
    .png()
    .toBuffer();
  return { contentType: "image/png", imageData };
}

async function extractStyles(root, pageUrl) {
  const pieces = [];
  const stylesheets = [];
  visit(root, (node) => {
    if (node.name === "style") pieces.push(nodeText(node, true));
    if (node.attribs?.style) pieces.push(node.attribs.style);
    if (
      node.name === "link" &&
      String(node.attribs?.rel || "").toLowerCase().split(/\s+/).includes("stylesheet") &&
      node.attribs?.href
    ) {
      try {
        const stylesheetUrl = new URL(node.attribs.href, pageUrl);
        if (["http:", "https:"].includes(stylesheetUrl.protocol)) stylesheets.push(stylesheetUrl.href);
      } catch {
        return;
      }
    }
  });

  const warnings = [];
  const stylesheetResponses = await Promise.all(
    [...new Set(stylesheets)].slice(0, MAX_STYLESHEETS).map(async (stylesheetUrl) => {
      try {
        return await fetchPublicWebsite(stylesheetUrl, {
          maxBytes: 250_000,
          accept: "text/css",
        });
      } catch (error) {
        warnings.push({
          code: error.code || "STYLESHEET_UNAVAILABLE",
          message: "Some site styles could not be read.",
        });
        return null;
      }
    }),
  );
  for (const response of stylesheetResponses) {
    if (response?.contentType.includes("text/css")) pieces.push(response.body);
  }

  return { styles: pieces.join("\n").slice(0, 1_000_000), warnings };
}

async function fetchWebsite({ websiteUrl, brandName, industry }) {
  let page = await fetchPublicWebsite(websiteUrl);
  if (!page.contentType.includes("text/html") && !page.contentType.includes("application/xhtml+xml")) {
    throw new AppError(422, "WEBSITE_NOT_HTML", "The provided URL did not return an HTML page.");
  }

  let document = parseDocument(page.body, { decodeEntities: true });
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const handoffTarget = findHandoffTarget(document, page.url);
    if (!handoffTarget) break;
    page = await fetchPublicWebsite(handoffTarget);
    if (!page.contentType.includes("text/html") && !page.contentType.includes("application/xhtml+xml")) {
      throw new AppError(422, "WEBSITE_NOT_HTML", "The website's regional destination did not return an HTML page.");
    }
    document = parseDocument(page.body, { decodeEntities: true });
  }
  const metadata = readMeta(document);
  const structuredData = collectStructuredData(document);
  const organization = selectStructuredBrand(structuredData);
  const title = normalizeText(findElements(document, "title").map((node) => nodeText(node)).join(" "), 300);
  const pageText = extractPageText(document);
  const hostnameName = titleCaseDomainLabel(page.url);
  const businessName = normalizeText(
    brandName ||
      organization.name ||
      metadata.get("og:site_name") ||
      title ||
      hostnameName,
    160,
  );
  let description = extractDescription(document, organization, metadata);
  if (!description) {
    const meaningfulParagraph = pageText
      .split(/\n+/)
      .map((line) => normalizeText(line, 4000))
      .find((line) => line.length >= 40);
    description = meaningfulParagraph || "";
  }
  const { styles, warnings } = await extractStyles(document, page.url);
  let logo;
  const logoErrors = [];
  for (const logoUrl of findLogoCandidates(document, organization, metadata, page.url)) {
    try {
      const logoResponse = await fetchPublicWebsite(logoUrl, {
        maxBytes: 1_000_000,
        accept: "image/*",
      });
      const normalizedLogo = await normalizeLogoImage(logoResponse);
      if (normalizedLogo) {
        logo = {
          url: logoUrl,
          altText: normalizeText(organization.name || title, 200),
          contentType: normalizedLogo.contentType,
          hasImage: true,
          imageData: normalizedLogo.imageData,
        };
        break;
      } else {
        logoErrors.push("LOGO_FORMAT_UNSUPPORTED");
      }
    } catch (error) {
      logoErrors.push(error.code || "LOGO_UNAVAILABLE");
    }
  }
  if (!logo && logoErrors.length) {
    warnings.push({
      code: logoErrors[logoErrors.length - 1],
      message: "The website logo could not be converted from its available image sources.",
    });
  }
  const productsAndServices = extractProducts(structuredData, document, {
    businessName,
    title,
    description,
  });
  const audienceRecord = structuredData.find((record) => record.audience);
  const audience = audienceRecord?.audience;
  const competitorRecords = structuredData.flatMap((record) => {
    const values = Array.isArray(record.competitor) ? record.competitor : [record.competitor];
    return values
      .filter(Boolean)
      .map((competitor) => {
        const businessName = normalizeText(
          typeof competitor === "string" ? competitor : competitor.name,
          160,
        );
        if (!businessName) return null;
        return {
          businessName,
          websiteUrl: competitor.url ? absoluteHttpUrl(competitor.url, page.url) : "",
          description: normalizeText(competitor.description || "", 1000),
          isAiSuggested: false,
        };
      })
      .filter(Boolean);
  });
  const fonts = extractTypography(styles);
  const brandColors = countColors(`${styles}\n${metadata.get("theme-color") || ""}`);
  const typography = {
    headingFont: fonts[0] || "",
    bodyFont: fonts[1] || fonts[0] || "",
    notes: fonts.join(", "),
  };

  return {
    websiteUrl: page.url,
    businessName,
    description,
    industry: normalizeText(industry || organization.industry || "", 120),
    productsAndServices,
    targetAudience: audience
      ? {
          summary: normalizeText(
            typeof audience === "string" ? audience : audience.audienceType || audience.name || audience.description,
            1000,
          ),
          interests: [],
          painPoints: [],
          source: "website_structured_data",
        }
      : undefined,
    logo,
    brandColors,
    typography,
    visualTheme: buildVisualTheme(brandColors, typography),
    competitors: competitorRecords.slice(0, 10),
    extractionMetadata: {
      sourceUrl: page.url,
      pageTitle: title,
      extractedAt: new Date(),
      pageText,
      warnings,
    },
  };
}

module.exports = {
  fetchWebsite,
  extractProducts,
  extractTextProducts,
  extractPageText,
  countColors,
  extractTypography,
  buildVisualTheme,
  collectStructuredData,
  findLogoCandidates,
  extractDescription,
  normalizeLogoImage,
  findHandoffTarget,
};
