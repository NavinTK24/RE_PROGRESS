/* =========================================================================
   FIELD LOG — app.js
   Edit the three values in CONFIG below and the site is fully wired up.
   Everything else (rendering, filtering, markdown, dark mode) just works.
   ========================================================================= */

const CONFIG = {
  // Shown in the header.
  TEAM_NAME: "Team Progress Portal",

  // Path (or full URL) to the JSON file Power Automate updates on every
  // form submission. See README.md for how this file gets populated.
  // A relative path ("./data.json") works when it lives in this same repo.
  DATA_URL: "./data.json",

  // Your Microsoft Form's public link (Forms > Share > "Get a link to view
  // and edit responses" — use the fill-in link, not the results link).
  // Used for the embedded "New Entry" modal.
  FORM_URL: "https://forms.office.com/r/REPLACE_WITH_YOUR_FORM_ID",
};

// -------------------------------------------------------------------------
// State
// -------------------------------------------------------------------------
let allEntries = [];

const el = (id) => document.getElementById(id);

// -------------------------------------------------------------------------
// Theme
// -------------------------------------------------------------------------
function initTheme() {
  el("themeToggle").addEventListener("click", () => {
    const isDark = document.documentElement.classList.toggle("dark");
    localStorage.setItem("logbook-theme", isDark ? "dark" : "light");
  });
}

// -------------------------------------------------------------------------
// Modal (embedded Microsoft Form)
// -------------------------------------------------------------------------
function initModal() {
  const modal = el("formModal");
  const frame = el("formFrame");
  const newTabLink = el("formNewTabLink");

  function open() {
    if (frame.src !== CONFIG.FORM_URL) frame.src = CONFIG.FORM_URL;
    newTabLink.href = CONFIG.FORM_URL;
    modal.classList.remove("hidden");
    document.body.style.overflow = "hidden";
  }
  function close() {
    modal.classList.add("hidden");
    document.body.style.overflow = "";
  }

  el("newEntryBtn").addEventListener("click", open);
  el("closeModal").addEventListener("click", close);
  modal.addEventListener("click", (e) => { if (e.target === modal) close(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
}

// -------------------------------------------------------------------------
// Data loading
// -------------------------------------------------------------------------
async function loadEntries() {
  el("loadingState").classList.remove("hidden");
  el("errorState").classList.add("hidden");
  el("emptyState").classList.add("hidden");
  el("feedRail").classList.add("hidden");

  try {
    // Cache-bust so GitHub Pages / the browser doesn't serve a stale copy
    // right after a new submission lands.
    const url = CONFIG.DATA_URL + (CONFIG.DATA_URL.includes("?") ? "&" : "?") + "t=" + Date.now();
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();

    allEntries = (Array.isArray(data) ? data : []).map(normalizeEntry).filter(Boolean);
    allEntries.sort((a, b) => b.sortKey.localeCompare(a.sortKey));

    populateFilterOptions();
    applyFilters();
  } catch (err) {
    console.error("Failed to load entries:", err);
    el("errorUrl").textContent = CONFIG.DATA_URL;
    el("loadingState").classList.add("hidden");
    el("errorState").classList.remove("hidden");
  }
}

function normalizeEntry(raw) {
  if (!raw || !raw.name || !raw.date) return null;
  const files = Array.isArray(raw.files)
    ? raw.files
    : (raw.fileUrl ? [{ name: raw.fileName || "Attachment", url: raw.fileUrl }] : []);
  return {
    id: raw.id || (raw.name + raw.date + (raw.timestamp || "")),
    name: String(raw.name).trim(),
    email: raw.email ? String(raw.email).trim() : "",
    date: raw.date,
    category: (raw.category || "General").trim(),
    content: raw.content || raw.log || "",
    files,
    timestamp: raw.timestamp || raw.date,
    sortKey: (raw.date || "") + "T" + (raw.timestamp || ""),
  };
}

// -------------------------------------------------------------------------
// Filter options
// -------------------------------------------------------------------------
function populateFilterOptions() {
  const members = [...new Set(allEntries.map(e => e.name))].sort();
  const categories = [...new Set(allEntries.map(e => e.category))].sort();

  fillSelect(el("memberFilter"), members, "All members");
  fillSelect(el("categoryFilter"), categories, "All categories");
}

function fillSelect(selectEl, values, allLabel) {
  const current = selectEl.value;
  selectEl.innerHTML = `<option value="">${allLabel}</option>`;
  values.forEach(v => {
    const opt = document.createElement("option");
    opt.value = v; opt.textContent = v;
    selectEl.appendChild(opt);
  });
  if (values.includes(current)) selectEl.value = current;
}

// -------------------------------------------------------------------------
// Filtering + rendering
// -------------------------------------------------------------------------
function applyFilters() {
  const q = el("searchInput").value.trim().toLowerCase();
  const member = el("memberFilter").value;
  const category = el("categoryFilter").value;
  const from = el("dateFrom").value;
  const to = el("dateTo").value;

  const filtered = allEntries.filter(e => {
    if (member && e.name !== member) return false;
    if (category && e.category !== category) return false;
    if (from && e.date < from) return false;
    if (to && e.date > to) return false;
    if (q) {
      const haystack = (e.name + " " + e.category + " " + e.content).toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  renderFeed(filtered);
}

function renderFeed(entries) {
  el("loadingState").classList.add("hidden");
  el("resultCount").textContent =
    entries.length === allEntries.length
      ? `${entries.length} entr${entries.length === 1 ? "y" : "ies"}`
      : `${entries.length} of ${allEntries.length} entries`;

  if (allEntries.length === 0) {
    el("emptyState").classList.remove("hidden");
    el("feedRail").classList.add("hidden");
    return;
  }

  el("emptyState").classList.add("hidden");
  el("feedRail").classList.remove("hidden");

  const list = el("feedList");
  const template = el("entryCardTemplate");
  list.innerHTML = "";

  entries.forEach((entry, idx) => {
    const node = template.content.cloneNode(true);

    const tickEl = node.querySelector(".entry-tick");
    tickEl.textContent = String(entries.length - idx).padStart(3, "0");

    node.querySelector(".entry-name").textContent = entry.name;
    node.querySelector(".entry-category").textContent = entry.category;
    node.querySelector(".entry-date").textContent = formatDate(entry.date);

    const contentEl = node.querySelector(".entry-content");
    const rawHtml = (window.marked ? marked.parse(entry.content || "") : escapeHtml(entry.content || ""));
    contentEl.innerHTML = window.DOMPurify ? DOMPurify.sanitize(rawHtml) : escapeHtml(entry.content || "");

    const filesEl = node.querySelector(".entry-files");
    entry.files.forEach(f => {
      const a = document.createElement("a");
      a.href = f.url; a.target = "_blank"; a.rel = "noopener";
      a.className = "file-chip";
      a.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-3.5 h-3.5"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg><span>${escapeHtml(f.name || "Attachment")}</span>`;
      filesEl.appendChild(a);
    });

    list.appendChild(node);
  });
}

function formatDate(isoDate) {
  const d = new Date(isoDate + "T00:00:00");
  if (isNaN(d)) return isoDate;
  return d.toLocaleDateString(undefined, { weekday: "short", year: "numeric", month: "short", day: "numeric" });
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

// -------------------------------------------------------------------------
// Wire up controls
// -------------------------------------------------------------------------
function initControls() {
  ["searchInput", "memberFilter", "categoryFilter", "dateFrom", "dateTo"].forEach(id => {
    el(id).addEventListener("input", applyFilters);
    el(id).addEventListener("change", applyFilters);
  });
  el("clearFilters").addEventListener("click", () => {
    el("searchInput").value = "";
    el("memberFilter").value = "";
    el("categoryFilter").value = "";
    el("dateFrom").value = "";
    el("dateTo").value = "";
    applyFilters();
  });
  el("refreshBtn").addEventListener("click", loadEntries);
}

// -------------------------------------------------------------------------
// Boot
// -------------------------------------------------------------------------
document.addEventListener("DOMContentLoaded", () => {
  el("teamNameLabel").textContent = CONFIG.TEAM_NAME;
  initTheme();
  initModal();
  initControls();
  loadEntries();
});