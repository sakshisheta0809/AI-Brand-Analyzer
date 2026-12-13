const sidebar = document.getElementById("sidebar");
const sidebarOverlay = document.getElementById("sidebarOverlay");
const menuToggle = document.getElementById("menuToggle");

function closeSidebar() {
  sidebar?.classList.remove("open");
  sidebarOverlay?.classList.remove("open");
  menuToggle?.setAttribute("aria-expanded", "false");
}

menuToggle?.addEventListener("click", () => {
  sidebar?.classList.add("open");
  sidebarOverlay?.classList.add("open");
  menuToggle.setAttribute("aria-expanded", "true");
});

sidebarOverlay?.addEventListener("click", closeSidebar);
