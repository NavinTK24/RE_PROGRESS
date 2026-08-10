/* =========================================================================
   FIELD LOG — auth.js
   Handles the login/signup page. Depends on supabase-client.js (loaded
   before this file) for the `sb` client instance.
   ========================================================================= */

const CONFIG = {
  TEAM_NAME: "Team Progress Portal", // shown in the header, edit freely
  ALLOWED_EMAIL_DOMAIN: "@kct.ac.in",
};

const el = (id) => document.getElementById(id);

// -------------------------------------------------------------------------
// Clock + theme (same behavior as the main dashboard)
// -------------------------------------------------------------------------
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

// -------------------------------------------------------------------------
// Tab switching
// -------------------------------------------------------------------------
function initTabs() {
  const tabLogin = el("tabLogin"), tabSignup = el("tabSignup");
  const loginForm = el("loginForm"), signupForm = el("signupForm");

  function showLogin() {
    tabLogin.classList.add("is-active"); tabLogin.setAttribute("aria-selected", "true");
    tabSignup.classList.remove("is-active"); tabSignup.setAttribute("aria-selected", "false");
    loginForm.classList.remove("hidden"); signupForm.classList.add("hidden");
    clearMessage();
  }
  function showSignup() {
    tabSignup.classList.add("is-active"); tabSignup.setAttribute("aria-selected", "true");
    tabLogin.classList.remove("is-active"); tabLogin.setAttribute("aria-selected", "false");
    signupForm.classList.remove("hidden"); loginForm.classList.add("hidden");
    clearMessage();
  }
  tabLogin.addEventListener("click", showLogin);
  tabSignup.addEventListener("click", showSignup);
}

// -------------------------------------------------------------------------
// Message banner
// -------------------------------------------------------------------------
function showMessage(text, kind) {
  const box = el("authMessage");
  box.textContent = text;
  box.classList.remove("hidden", "auth-message-error", "auth-message-ok");
  box.classList.add(kind === "error" ? "auth-message-error" : "auth-message-ok");
}
function clearMessage() {
  el("authMessage").classList.add("hidden");
}

// -------------------------------------------------------------------------
// Populate the team dropdown (public read, no login required)
// -------------------------------------------------------------------------
async function loadTeams() {
  const select = el("signupTeam");
  const { data, error } = await sb.from("teams").select("id, name").order("name");
  if (error || !data || data.length === 0) {
    select.innerHTML = `<option value="" disabled selected>No teams yet — ask an admin</option>`;
    return;
  }
  select.innerHTML = `<option value="" disabled selected>Choose your team…</option>`;
  data.forEach(t => {
    const opt = document.createElement("option");
    opt.value = t.id; opt.textContent = t.name;
    select.appendChild(opt);
  });
}

// -------------------------------------------------------------------------
// Signup
// -------------------------------------------------------------------------
function initSignup() {
  el("signupForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    clearMessage();

    const email = el("signupEmail").value.trim().toLowerCase();
    const teamId = el("signupTeam").value;
    const pw1 = el("signupPassword").value;
    const pw2 = el("signupPassword2").value;

    if (!email.endsWith(CONFIG.ALLOWED_EMAIL_DOMAIN)) {
      showMessage(`Use your ${CONFIG.ALLOWED_EMAIL_DOMAIN} email address.`, "error");
      return;
    }
    if (!teamId) {
      showMessage("Choose a team.", "error");
      return;
    }
    if (pw1.length < 8) {
      showMessage("Password must be at least 8 characters.", "error");
      return;
    }
    if (pw1 !== pw2) {
      showMessage("Passwords don't match.", "error");
      return;
    }

    const submitBtn = e.target.querySelector("button[type=submit]");
    submitBtn.disabled = true; submitBtn.textContent = "Submitting…";

    const { error } = await sb.auth.signUp({
      email,
      password: pw1,
      options: { data: { team_id: teamId } },
    });

    submitBtn.disabled = false; submitBtn.textContent = "Request Access";

    if (error) {
      showMessage(error.message || "Signup failed. Try again.", "error");
      return;
    }

    await sb.auth.signOut(); // don't leave a pending user "half logged in"
    e.target.reset();
    showMessage("Request submitted. An admin needs to approve your account before you can log in — check back soon.", "ok");
  });
}

// -------------------------------------------------------------------------
// Login
// -------------------------------------------------------------------------
function initLogin() {
  el("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    clearMessage();

    const email = el("loginEmail").value.trim().toLowerCase();
    const password = el("loginPassword").value;

    const submitBtn = e.target.querySelector("button[type=submit]");
    submitBtn.disabled = true; submitBtn.textContent = "Logging in…";

    const { data: signInData, error: signInError } = await sb.auth.signInWithPassword({ email, password });

    if (signInError) {
      submitBtn.disabled = false; submitBtn.textContent = "Log In";
      showMessage("Invalid email or password.", "error");
      return;
    }

    const { data: profile, error: profileError } = await sb
      .from("profiles")
      .select("status, role")
      .eq("id", signInData.user.id)
      .single();

    submitBtn.disabled = false; submitBtn.textContent = "Log In";

    if (profileError || !profile) {
      await sb.auth.signOut();
      showMessage("Couldn't find your account profile. Contact an admin.", "error");
      return;
    }

    if (profile.status === "pending") {
      await sb.auth.signOut();
      showMessage("Your account is still awaiting admin approval.", "error");
      return;
    }
    if (profile.status === "rejected") {
      await sb.auth.signOut();
      showMessage("Your access request was declined. Contact an admin.", "error");
      return;
    }

    window.location.href = "dashboard.html";
  });
}

// -------------------------------------------------------------------------
// If already logged in and approved, skip straight to the dashboard
// -------------------------------------------------------------------------
async function checkExistingSession() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return;

  const { data: profile } = await sb
    .from("profiles")
    .select("status")
    .eq("id", session.user.id)
    .single();

  if (profile && profile.status === "approved") {
    window.location.href = "dashboard.html";
  }
}

// -------------------------------------------------------------------------
// Boot
// -------------------------------------------------------------------------
document.addEventListener("DOMContentLoaded", () => {
  el("teamNameLabel").textContent = CONFIG.TEAM_NAME;
  startClock();
  initTheme();
  initTabs();
  initSignup();
  initLogin();
  loadTeams();
  checkExistingSession();
});