const authPage = document.body.classList.contains("auth-page");
const protectedPage = document.body.hasAttribute("data-requires-auth");

function safeNextPath() {
  const requested = new URLSearchParams(window.location.search).get("next") || "dashboard.html";
  const allowedPages = new Set(["index.html", "dashboard.html", "analyzer.html", "chat.html"]);
  try {
    const target = new URL(requested, window.location.href);
    if (
      target.origin !== window.location.origin ||
      !allowedPages.has(target.pathname.split("/").pop())
    ) {
      return "dashboard.html";
    }
    return `${target.pathname}${target.search}${target.hash}`;
  } catch {
    return "dashboard.html";
  }
}

function redirectToLogin() {
  const next = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  window.location.replace(`login.html?next=${encodeURIComponent(next)}`);
}

function showAuthMessage(message, isError = true) {
  const element = document.getElementById("authMessage");
  if (!element) return;
  element.textContent = message;
  element.classList.toggle("is-error", isError);
  element.hidden = !message;
}

function setAuthBusy(form, busy) {
  form.querySelectorAll("input, button[type=submit]").forEach((control) => {
    control.disabled = busy;
  });
  form.setAttribute("aria-busy", String(busy));
}

function bindAuthForm(formId, mode) {
  const form = document.getElementById(formId);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    showAuthMessage("");
    if (!form.reportValidity()) return;

    const formData = new FormData(form);
    const payload = Object.fromEntries(formData.entries());
    setAuthBusy(form, true);
    try {
      await window.BrandAIAPI.request(`/auth/${mode}`, { method: "POST", body: payload });
      window.location.replace(safeNextPath());
    } catch (error) {
      showAuthMessage(error.message);
    } finally {
      setAuthBusy(form, false);
    }
  });
}

function initializeAuthPage() {
  const loginForm = document.getElementById("loginForm");
  const registerForm = document.getElementById("registerForm");
  const title = document.getElementById("authTitle");
  const description = document.getElementById("authDescription");
  const next = safeNextPath();

  document.querySelectorAll("[data-auth-mode]").forEach((button) => {
    button.addEventListener("click", () => {
      const registering = button.dataset.authMode === "register";
      loginForm.hidden = registering;
      registerForm.hidden = !registering;
      title.textContent = registering ? "Create your account" : "Welcome back";
      description.textContent = registering
        ? "Create a private workspace for your saved brand profiles."
        : "Sign in to view your saved brand profiles and content.";
      document.querySelectorAll("[data-auth-mode]").forEach((tab) => {
        const selected = tab === button;
        tab.classList.toggle("active", selected);
        tab.setAttribute("aria-selected", String(selected));
      });
      showAuthMessage("");
    });
  });

  bindAuthForm("loginForm", "login");
  bindAuthForm("registerForm", "register");
  window.BrandAIAPI.request("/auth/me")
    .then(() => window.location.replace(next))
    .catch((error) => {
      if (error.status !== 401) showAuthMessage(error.message);
    });
}

function initializeProtectedPage() {
  document.body.classList.add("auth-pending");
  window.addEventListener("brandai:unauthorized", redirectToLogin);
  const ready = window.BrandAIAPI.request("/auth/me")
    .then(({ data }) => {
      const user = data.user;
      window.BrandAIUser = user;
      const workspaceName = document.getElementById("workspaceName");
      if (workspaceName) workspaceName.textContent = `${user.name}'s workspace`;
      document.body.classList.remove("auth-pending");
      document.getElementById("authGuardStatus").hidden = true;
      document.getElementById("logoutButton")?.addEventListener("click", async (event) => {
        const button = event.currentTarget;
        button.disabled = true;
        try {
          await window.BrandAIAPI.request("/auth/logout", { method: "POST" });
          window.location.replace("login.html");
        } catch (error) {
          button.disabled = false;
          const status = document.getElementById("authGuardStatus");
          status.textContent = `Could not sign out: ${error.message}`;
          status.hidden = false;
        }
      });
      return user;
    })
    .catch((error) => {
      if (error.status === 401) {
        redirectToLogin();
        return null;
      }
      document.body.classList.remove("auth-pending");
      const status = document.getElementById("authGuardStatus");
      status.textContent = `Could not verify your account: ${error.message}`;
      status.hidden = false;
      return null;
    });
  window.BrandAIAuth = Object.freeze({ ready });
}

if (authPage) initializeAuthPage();
if (protectedPage) initializeProtectedPage();
