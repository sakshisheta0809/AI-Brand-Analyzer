const SESSION_COOKIE_NAME = "brandai_session";
const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

function cookieAttributes() {
  const attributes = [
    "Path=/api",
    "HttpOnly",
    "SameSite=Lax",
  ];
  if (process.env.NODE_ENV === "production") attributes.push("Secure");
  return attributes;
}

function readSessionToken(req) {
  const cookieHeader = req.get("cookie");
  if (!cookieHeader) return "";
  const cookie = cookieHeader.split(";").map((part) => part.trim())
    .find((part) => part.startsWith(`${SESSION_COOKIE_NAME}=`));
  return cookie ? cookie.slice(SESSION_COOKIE_NAME.length + 1) : "";
}

function setSessionCookie(res, token) {
  const attributes = cookieAttributes();
  attributes.push(`Max-Age=${SESSION_MAX_AGE_SECONDS}`);
  res.append("Set-Cookie", `${SESSION_COOKIE_NAME}=${token}; ${attributes.join("; ")}`);
}

function clearSessionCookie(res) {
  const attributes = cookieAttributes();
  attributes.push("Max-Age=0", "Expires=Thu, 01 Jan 1970 00:00:00 GMT");
  res.append("Set-Cookie", `${SESSION_COOKIE_NAME}=; ${attributes.join("; ")}`);
}

module.exports = {
  SESSION_MAX_AGE_SECONDS,
  clearSessionCookie,
  readSessionToken,
  setSessionCookie,
};
