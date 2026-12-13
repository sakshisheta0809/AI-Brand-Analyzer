const defaultOrigins = [
  "http://localhost:8080",
  "http://127.0.0.1:8080",
  "http://localhost:5500",
  "http://127.0.0.1:5500",
];

function getAllowedOrigins() {
  const configuredOrigins = process.env.FRONTEND_ORIGINS;
  return (configuredOrigins === undefined ? defaultOrigins.join(",") : configuredOrigins)
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}

module.exports = { getAllowedOrigins };
