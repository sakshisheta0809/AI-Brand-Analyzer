(function initializeBrandAIAPI(root) {
  const location = root.location;
  const runningFromSeparateFrontend =
    location && ["8080", "5500"].includes(location.port);
  const defaultBaseUrl =
    location && location.origin && location.origin !== "null"
      ? runningFromSeparateFrontend
        ? `${location.protocol}//${location.hostname}:3000/api`
        : `${location.origin}/api`
      : "http://localhost:3000/api";
  const configuredBaseUrl = root.BRANDAI_API_BASE_URL || defaultBaseUrl;
  const apiBaseUrl = configuredBaseUrl.replace(/\/+$/, "");

  async function request(path, { method = "GET", body, signal } = {}) {
    const headers = { Accept: "application/json" };
    const requestOptions = { method, headers, signal, credentials: "include" };

    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
      requestOptions.body = JSON.stringify(body);
    }

    let response;
    try {
      response = await root.fetch(`${apiBaseUrl}${path}`, requestOptions);
    } catch (cause) {
      const error = new Error(`Unable to connect to the BrandAI API at ${apiBaseUrl}.`);
      error.cause = cause;
      throw error;
    }

    if (response.status === 204) return null;

    const contentType = response.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
      throw new Error(`The API returned an unexpected response format (HTTP ${response.status}).`);
    }

    let payload;
    try {
      payload = await response.json();
    } catch (cause) {
      const error = new Error(`The API returned invalid JSON (HTTP ${response.status}).`);
      error.cause = cause;
      throw error;
    }

    if (!response.ok) {
      const apiError = payload && payload.error;
      const error = new Error(
        (apiError && apiError.message) || `The API request failed (HTTP ${response.status}).`,
      );
      error.status = response.status;
      error.code = apiError && apiError.code;
      if (response.status === 401 && !path.startsWith("/auth/")) {
        root.dispatchEvent(new Event("brandai:unauthorized"));
      }
      throw error;
    }

    return payload;
  }

  async function fetchBinary(path, signal) {
    const normalizedPath = String(path || "").replace(/^\/api(?=\/)/, "");
    let response;
    try {
      response = await root.fetch(`${apiBaseUrl}${normalizedPath}`, {
        method: "GET",
        headers: { Accept: "image/png" },
        signal,
        credentials: "include",
      });
    } catch (cause) {
      const error = new Error(`Unable to load this image from the BrandAI API.`);
      error.cause = cause;
      throw error;
    }

    if (!response.ok) {
      let message = `The image request failed (HTTP ${response.status}).`;
      try {
        const payload = await response.json();
        message = payload?.error?.message || message;
      } catch {
        // The response may be binary or empty; keep the HTTP fallback.
      }
      const error = new Error(message);
      error.status = response.status;
      if (response.status === 401) {
        root.dispatchEvent(new Event("brandai:unauthorized"));
      }
      throw error;
    }

    return response.blob();
  }

  async function fetchDataUrl(path, signal) {
    const blob = await fetchBinary(path, signal);
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("Could not encode the generated image for preview."));
      reader.readAsDataURL(blob);
    });
  }

  const api = Object.freeze({
    baseUrl: apiBaseUrl,
    getHealth: () => request("/health"),
    request,
    fetchBinary,
    fetchDataUrl,
  });

  root.BrandAIAPI = api;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
