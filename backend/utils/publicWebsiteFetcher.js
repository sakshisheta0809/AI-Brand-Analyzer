const dns = require("node:dns").promises;
const http = require("node:http");
const https = require("node:https");
const ipaddr = require("ipaddr.js");
const axios = require("axios");
const AppError = require("./appError");

const MAX_REDIRECTS = 4;
const BLOCKED_HOST_SUFFIXES = [".localhost", ".local", ".internal", ".test", ".invalid"];

function isPublicAddress(address) {
  try {
    let parsed = ipaddr.parse(address);
    if (parsed.kind() === "ipv6" && parsed.isIPv4MappedAddress()) {
      parsed = parsed.toIPv4Address();
    }
    return parsed.range() === "unicast";
  } catch {
    return false;
  }
}

function parsePublicUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new AppError(400, "INVALID_WEBSITE_URL", "Enter a valid website URL.");
  }

  const hostname = url.hostname.replace(/^\[|\]$/g, "").toLowerCase().replace(/\.$/, "");
  const blockedHost =
    hostname === "localhost" ||
    BLOCKED_HOST_SUFFIXES.some((suffix) => hostname.endsWith(suffix));
  const defaultPort = url.protocol === "https:" ? "443" : "80";

  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    blockedHost ||
    (url.port && url.port !== defaultPort)
  ) {
    throw new AppError(
      400,
      "UNSUPPORTED_WEBSITE_URL",
      "Only public HTTP or HTTPS websites on standard ports can be analyzed.",
    );
  }

  return { url, hostname };
}

async function resolvePublicAddresses(hostname) {
  let addresses;
  if (ipaddr.isValid(hostname)) {
    const parsed = ipaddr.parse(hostname);
    addresses = [{ address: hostname, family: parsed.kind() === "ipv6" ? 6 : 4 }];
  } else {
    try {
      addresses = await dns.lookup(hostname, { all: true, verbatim: true });
    } catch {
      throw new AppError(422, "WEBSITE_DNS_FAILED", "The website hostname could not be resolved.");
    }
  }

  if (!addresses.length || addresses.some(({ address }) => !isPublicAddress(address))) {
    throw new AppError(
      400,
      "NON_PUBLIC_WEBSITE",
      "The website must resolve only to publicly routable IP addresses.",
    );
  }

  return addresses;
}

function pinnedLookup(addresses) {
  return (hostname, options, callback) => {
    if (typeof options === "function") {
      callback = options;
      options = {};
    }

    if (options && options.all) {
      callback(null, addresses);
      return;
    }

    const address = addresses.find((item) => !options || !options.family || item.family === options.family);
    if (!address) {
      callback(new Error("No validated address is available for this address family."));
      return;
    }
    callback(null, address.address, address.family);
  };
}

async function fetchPublicWebsite(value, { maxBytes = 1_500_000, accept = "text/html" } = {}) {
  let currentUrl = value;

  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
    const { url, hostname } = parsePublicUrl(currentUrl);
    const addresses = await resolvePublicAddresses(hostname);
    const lookup = pinnedLookup(addresses);
    const agentOptions = { keepAlive: false, lookup };
    const agent =
      url.protocol === "https:"
        ? new https.Agent(agentOptions)
        : new http.Agent(agentOptions);

    let response;
    try {
      response = await axios.get(url.href, {
        httpAgent: url.protocol === "http:" ? agent : undefined,
        httpsAgent: url.protocol === "https:" ? agent : undefined,
        proxy: false,
        maxRedirects: 0,
        timeout: 10000,
        maxContentLength: maxBytes,
        maxBodyLength: maxBytes,
        responseType: "arraybuffer",
        headers: {
          Accept: accept === "text/html"
            ? "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
            : accept,
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          "Accept-Language": "en-US,en;q=0.9",
          "Cache-Control": "no-cache",
        },
        validateStatus: () => true,
      });
    } catch (error) {
      if (error instanceof AppError) throw error;
      if (error.code === "ERR_BAD_RESPONSE" || error.message.includes("maxContentLength")) {
        throw new AppError(413, "WEBSITE_TOO_LARGE", "The website response exceeded the size limit.");
      }
      if (error.code === "ECONNABORTED") {
        throw new AppError(504, "WEBSITE_TIMEOUT", "The website took too long to respond.");
      }
      throw new AppError(502, "WEBSITE_FETCH_FAILED", "The public website could not be fetched.");
    } finally {
      agent.destroy();
    }

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.location;
      if (!location || redirects === MAX_REDIRECTS) {
        throw new AppError(502, "WEBSITE_REDIRECT_FAILED", "The website redirected too many times.");
      }
      currentUrl = new URL(location, url).href;
      continue;
    }

    if (response.status < 200 || response.status >= 300) {
      throw new AppError(502, "WEBSITE_HTTP_ERROR", "The website returned an unsuccessful response.");
    }

    const bodyBuffer = Buffer.isBuffer(response.data)
      ? response.data
      : Buffer.from(response.data);
    const contentType = String(response.headers["content-type"] || "").toLowerCase();
    if (bodyBuffer.length > maxBytes) {
      throw new AppError(413, "WEBSITE_TOO_LARGE", "The website response exceeded the size limit.");
    }

    return {
      body: bodyBuffer.toString("utf8"),
      bodyBuffer,
      contentType,
      url: url.href,
    };
  }

  throw new AppError(502, "WEBSITE_REDIRECT_FAILED", "The website redirected too many times.");
}

module.exports = { fetchPublicWebsite, isPublicAddress, parsePublicUrl };
