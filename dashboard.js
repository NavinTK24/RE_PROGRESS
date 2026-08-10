/* =========================================================================
   FIELD LOG — dashboard.js
   Session-gated. Shows the admin approval queue for admins, a placeholder
   for members. Depends on supabase-client.js loaded first.
   ========================================================================= */

const CONFIG = { TEAM_NAME: "Team Progress Portal" };
const el = (id) => document.getElementById(id);

function startClock() {
  const clockEl = el("liveClock");
  function tick() {
    const now = new Date();
    clockEl.textContent = now.toLocaleDateString(undefined, {
      weekday: "long", year: "numeric", month: "long", day: "numeric",
    }) + " — " + now.toLocaleTimeString();
  }
  tick();
  setInterval(tick, 1000);
}

function initTheme() {
  el("themeToggle").addEventListener("click", () => {
    const isDark = document.documentElement.classList.toggle("dark");
    localStorage.setItem("logbook-theme", isDark ? "dark" : "light");
  });
}

function initSignOut() {
  el("signOutBtn").addEventListener("click", async () => {
    await sb.auth.signOut();
    window.location.href = "login.html";
  });
}

// -------------------------------------------------------------------------
// Admin: pending approvals
// -------------------------------------------------------------------------
async function loadPending() {
  const { data, error } = await sb
    .from("profiles")
    .select("id, email, created_at, team_id, teams(name)")
    .eq("status", "pending")
    .order("created_at", { ascending: true });

  const list = el("pendingList");
  const empty = el("pendingEmpty");
  list.innerHTML = "";

  if (error || !data || data.length === 0) {
    empty.classList.remove("hidden");
    el("pendingCount").textContent = "0 waiting";
    return;
  }

  empty.classList.add("hidden");
  el("pendingCount").textContent = `${data.length} waiting`;

  data.forEach(row => {
    const card = document.createElement("div");
    card.className = "log-card";
    card.style.marginLeft = "0";
    card.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p class="font-display font-semibold">${escapeHtml(row.email)}</p>
          <p class="font-mono text-xs text-soft mt-0.5">
            Team: ${escapeHtml(row.teams?.name || "—")} ·
            Requested ${new Date(row.created_at).toLocaleDateString()}
          </p>
        </div>
        <div class="flex gap-2">
          <button class="btn-primary approve-btn" data-id="${row.id}">Approve</button>
          <button class="icon-btn reject-btn" data-id="${row.id}" title="Reject" aria-label="Reject">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-4 h-4"><path d="M18 6 6 18M6 6l12 12"/></svg>
          </button>
        </div>
      </div>`;
    list.appendChild(card);
  });

  list.querySelectorAll(".approve-btn").forEach(btn => {
    btn.addEventListener("click", () => setStatus(btn.dataset.id, "approved"));
  });
  list.querySelectorAll(".reject-btn").forEach(btn => {
    btn.addEventListener("click", () => setStatus(btn.dataset.id, "rejected"));
  });
}

async function setStatus(profileId, status) {
  const { data: { user } } = await sb.auth.getUser();
  await sb.from("profiles").update({
    status,
    approved_at: new Date().toISOString(),
    approved_by: user.id,
  }).eq("id", profileId);
  loadPending();
}

// -------------------------------------------------------------------------
// Admin: team boxes (read-only list for now; create/manage comes later)
// -------------------------------------------------------------------------
async function loadTeamBoxes() {
  const { data } = await sb.from("teams").select("id, name").order("name");
  const box = el("teamBoxes");
  box.innerHTML = "";
  (data || []).forEach(t => {
    const chip = document.createElement("div");
    chip.className = "stamp-tag";
    chip.style.transform = "none";
    chip.textContent = `Team: ${t.name}`;
    box.appendChild(chip);
  });
  const addChip = document.createElement("button");
  addChip.className = "icon-btn";
  addChip.title = "Add team (coming soon)";
  addChip.textContent = "+";
  addChip.disabled = true;
  box.appendChild(addChip);
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str ?? "";
  return div.innerHTML;
}

// -------------------------------------------------------------------------
// Boot: guard the route, then branch by role
// -------------------------------------------------------------------------
async function boot() {
  el("teamNameLabel").textContent = CONFIG.TEAM_NAME;
  startClock();
  initTheme();
  initSignOut();

  const { data: { session } } = await sb.auth.getSession();
  if (!session) { window.location.href = "login.html"; return; }

  const { data: profile, error } = await sb
    .from("profiles")
    .select("status, role, email")
    .eq("id", session.user.id)
    .single();

  if (error || !profile || profile.status !== "approved") {
    await sb.auth.signOut();
    window.location.href = "login.html";
    return;
  }

  el("whoami").textContent = profile.email;
  el("loadingState").classList.add("hidden");

  if (profile.role === "admin") {
    el("adminView").classList.remove("hidden");
    loadPending();
    loadTeamBoxes();
  } else {
    el("memberView").classList.remove("hidden");
    el("memberEmail").textContent = profile.email;
  }
}

document.addEventListener("DOMContentLoaded", boot);