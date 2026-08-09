# Field Log — Team Progress Portal

A $0 daily work-log and file-sharing portal. Static site on GitHub Pages,
files stored in your institution's OneDrive, form intake via Microsoft
Forms, and a Power Automate flow that stitches the two together — no paid
hosting, no exposed API secrets, no Azure developer account required for
team members.

```
Team member
   │  fills out
   ▼
Microsoft Form  ──file upload──▶  OneDrive "Apps/Microsoft Forms" folder
   │
   │  triggers
   ▼
Power Automate flow
   │  1. moves/renames the file into your target OneDrive folder
   │  2. creates an org/anonymous share link for it
   │  3. commits a new entry to data.json in your GitHub repo
   ▼
GitHub Pages site (this repo)
   │  fetches data.json client-side, renders cards, no auth needed
   ▼
Team member's browser
```

The key design decision: **the browser never talks to Microsoft Graph or
OneDrive directly.** It only ever fetches a plain JSON file that lives in
your own GitHub repo. Power Automate is the only thing with credentials,
and those credentials live inside Power Automate's encrypted connection
store — they never touch client-side code.

---

## Part 1 — Architecture in detail

### Why this approach (and not a client-side OneDrive API call)

A pure client-side integration would require every visitor's browser to
authenticate against Microsoft Graph, which means either (a) shipping an
app secret in your JavaScript — a hard no — or (b) making every team
member sign into an Azure AD app registration just to submit a daily
update. Both are worse than routing writes through Power Automate, which
runs under one authenticated connection (yours) and needs no client secret
of any kind.

### The three pieces

1. **Microsoft Forms** — the only "write" surface team members interact
   with. Handles the file upload UI and stores raw files in a Forms-owned
   OneDrive folder (`Apps/Microsoft Forms/<Form name>/`) automatically —
   this is a fixed behavior of Forms file-upload questions, not something
   you configure.
2. **Power Automate** — triggered on every new form response. Moves the
   file into your actual project folder, generates a shareable link, and
   pushes a new JSON record straight to your GitHub repo via the GitHub
   REST API.
3. **GitHub Pages** — serves `index.html` / `app.js` / `styles.css` and
   the `data.json` the site reads. Because `data.json` lives in the same
   repo, there's no CORS issue and no OneDrive sharing-link quirks to
   fight with on the read side.

---

## Part 2 — Microsoft Forms setup

1. Go to **forms.office.com**, signed in with your institutional (Office
   365 Education) account.
2. **New Form** → name it, e.g. "Daily Progress Log".
3. Add these questions, in this order (the flow in Part 3 references them
   by position, so keep this order or adjust the flow to match):
   1. **Name** — Text, "Required"
   2. **Date** — Date, "Required"
   3. **Category / Tag** — Choice (add your project's tags, e.g.
      Firmware, PCB Design, Testing, Aerodynamics) or Text if you want it
      freeform — "Required"
   4. **Progress Log** — Text, toggle **"Long answer"** on. Tell
      respondents in the question subtitle that Markdown is supported
      (e.g. `**bold**`, `- bullets`, `` `code` ``) — "Required"
   5. **File Attachment** — File upload, set a reasonable size limit (e.g.
      25 MB — OneDrive Education tenants typically allow much more, but
      keep uploads fast) — leave "Required" off if some entries won't
      have a file.
4. **Settings (⚙) →**
   - "Who can fill out this form": *Only people in my organization* (keeps
     uploads authenticated and avoids anonymous-upload abuse).
   - "Record name" (under Options for respondents) can stay off — we
     capture name via the question itself so the flow can read it
     reliably.
5. Click **Share** → copy the link under **"Share as a template"** is
   *not* what you want — copy the plain **respondent link**
   (`https://forms.office.com/r/xxxxxxxxxx`). This is your `FORM_URL`.

---

## Part 3 — Power Automate flow

Go to **make.powerautomate.com** (same institutional login) → **Create**
→ **Automated cloud flow**.

### Trigger

- Search connector: **Microsoft Forms** → trigger **"When a new response
  is submitted"**.
- Form Id: select the form you built in Part 2.

### Step 1 — Get response details

- Connector: **Microsoft Forms** → **"Get response details"**.
- Form Id: same form.
- Response Id: `List of response notifications Response Id` (dynamic
  content from the trigger).

This gives you the actual field values, including the uploaded file's
internal ID.

### Step 2 — Get the uploaded file's content

Forms exposes file-upload answers as a JSON string containing a `link` to
the file in the hidden Forms OneDrive folder. Add:

- **Compose** action → Inputs: the file-upload field from Step 1 (e.g.
  `File Attachment`). This is a JSON array like
  `[{"name":"photo.jpg","link":"https://...","id":"..."}]`.
- **Parse JSON** action → Content: output of the Compose above → Schema:
  click **"Generate from sample"** and paste one real submission's raw
  value (submit a test response first, then check the flow run history
  to copy the exact shape).
- **OneDrive for Business** → **"Get file content using path"** (or `Get
  file content` by the `id` from the parsed JSON) → this pulls the actual
  file bytes from the Forms-owned folder.

### Step 3 — Copy the file into your target OneDrive folder

- **OneDrive for Business** → **"Create file"**.
- Folder Path: your project's folder, e.g.
  `/TeamLogPortal/Uploads/2026`.
- File Name: build something collision-proof and sortable, e.g. using an
  **expression**:
  `concat(formatDateTime(utcNow(),'yyyy-MM-dd'), '_', triggerBody()?['responder']['displayName'], '_', items('Apply_to_each')?['name'])`
  (adjust field names to match your parsed JSON — Power Automate's
  dynamic-content picker will show the exact tokens once Step 2 is
  wired up).
- File Content: output of "Get file content" from Step 2.

> If a submission can have **multiple files**, wrap Steps 2–3 in an
> **Apply to each** over the parsed file-upload array, and collect each
> new file's link into an array variable (`Initialize variable` →
> `files_out`, type Array; `Append to array variable` inside the loop).

### Step 4 — Create a shareable link for the new file

- **OneDrive for Business** → **"Create share link"**.
- File: the `Id` output from "Create file" (Step 3).
- Link Type: `View`.
- Link Scope: `Organization` if only team members with institutional
  logins should open attachments, or `Anonymous` if you want anyone with
  the link (e.g. external evaluators) to preview/download without
  signing in. Confirm your tenant's external sharing policy allows
  `Anonymous` before choosing it — some Education tenants block it by
  IT policy.
- Capture the `Link.WebUrl` output — this is what goes into `data.json`.

### Step 5 — Build the new entry object

- **Compose** action, name it `NewEntryJson`, Inputs (expression, switch
  to the *expression* tab in the JSON box or build with dynamic content):

```json
{
  "id": "@{guid()}",
  "name": "@{body('Get_response_details')?['r_name_field_id']}",
  "date": "@{formatDateTime(body('Get_response_details')?['r_date_field_id'],'yyyy-MM-dd')}",
  "category": "@{body('Get_response_details')?['r_category_field_id']}",
  "content": "@{body('Get_response_details')?['r_progresslog_field_id']}",
  "files": [
    {
      "name": "@{items('Apply_to_each')?['name']}",
      "url": "@{body('Create_share_link')?['link']?['webUrl']}"
    }
  ],
  "timestamp": "@{utcNow()}"
}
```

The `r_*_field_id` tokens are auto-filled by the dynamic content picker —
don't type them by hand, click each field from the list Power Automate
shows you.

> **Note on Markdown text and JSON escaping:** Power Automate's
> `Compose`/`Create file` actions escape strings for you automatically
> when you build JSON through the designer's dynamic-content picker, so
> line breaks and quotes in the progress log won't break the file. If you
> hand-edit expressions, wrap free text fields in the `replace()`
> function to escape stray double-quotes, or simply build the object with
> the **"Parse JSON" + "Compose"** combo shown above rather than typing
> raw JSON strings.

### Step 6 — Append the entry to `data.json` on GitHub

This step writes directly to your GitHub repo using the [GitHub Contents
API](https://docs.github.com/en/rest/repos/contents), so the static site
picks up the new entry on next page load — no OneDrive anonymous JSON
link, no CORS headaches.

**6a. Create a GitHub token (once):**
- GitHub → your avatar → **Settings** → **Developer settings** → **Fine-
  grained personal access tokens** → **Generate new token**.
- Repository access: *Only select repositories* → pick this repo.
- Permissions: **Contents → Read and write**. Nothing else.
- Set an expiration (90–365 days) — set a calendar reminder to rotate it.
- Copy the token once; you can't view it again.

**6b. Get the current file (need its SHA to update it):**
- **HTTP** action:
  - Method: `GET`
  - URI: `https://api.github.com/repos/<owner>/<repo>/contents/data.json`
  - Headers: `Authorization: Bearer <YOUR_TOKEN>`, `Accept:
    application/vnd.github+json`
  - **Mark the Authorization header's value as a secure input** (click
    the "..." on the action → Settings → "Secure Inputs" On) so it never
    appears in run history logs.
- **Parse JSON** the response → schema from a sample GET response
  (fields you need: `sha`, `content` — the latter is base64-encoded).

**6c. Decode, append, re-encode:**
- **Compose** → `base64ToString(body('Parse_JSON_2')?['content'])` →
  gives you the current `data.json` text.
- **Compose** → `json(outputs('Compose_decoded'))` → gives you the
  current array as a real JSON value you can manipulate.
- **Compose** (`UpdatedArray`) →
  `union(createArray(outputs('NewEntryJson')), outputs('Compose_current_array'))`
  — prepends the new entry so newest-first ordering is already baked in
  (the site also sorts client-side, so this is a nice-to-have, not
  load-bearing).
- **Compose** (`EncodedContent`) →
  `base64(string(outputs('UpdatedArray')))`

**6d. Write it back:**
- **HTTP** action:
  - Method: `PUT`
  - URI: same contents URL as 6b.
  - Headers: same `Authorization` (secure input again) + `Accept:
    application/vnd.github+json`
  - Body:
    ```json
    {
      "message": "Add log entry from @{body('Get_response_details')?['r_name_field_id']}",
      "content": "@{outputs('EncodedContent')}",
      "sha": "@{body('Parse_JSON_2')?['sha']}"
    }
    ```

That's it — the flow now: intake → move file → share link → commit
`data.json`. Test it end-to-end with a real form submission and watch the
flow's run history for failures (the two most common: field-ID mismatches
in Step 5, and a stale `sha` in Step 6d if two submissions land within
seconds of each other — GitHub will reject the second write with a 409;
add a **Retry policy** on the PUT action, set to 3 retries with a short
interval, to self-heal that race).

### Alternative to Step 6 (pure-Microsoft path, no GitHub token)

If you'd rather not create a GitHub token at all, you can instead:

1. Keep `data.json` inside the same OneDrive folder as the uploads.
2. In Step 6, use **OneDrive for Business → "Update file"** instead of
   the GitHub HTTP calls, updating the OneDrive-hosted `data.json`
   directly.
3. Create one **Anonymous, view-only** share link for `data.json` itself
   (once, manually), then convert it to a direct-download URL by
   appending `&download=1` to the share link (works for OneDrive for
   Business "my.sharepoint.com" links), and set that as `DATA_URL` in
   `app.js`.

This avoids the GitHub API entirely but is more fragile: anonymous
OneDrive links can get throttled or blocked by tenant policy, and
`&download=1` link behavior has changed before across SharePoint
versions. The GitHub-commit approach in Step 6 is the one we recommend as
primary.

---

## Part 4 — Extracting direct links for files

Whichever OneDrive action creates the share link (Step 4 above), always
request **View** scope, not Edit — team members and evaluators should
never be able to overwrite an uploaded file via the link in the feed. If
you later need a *direct download* (skip the OneDrive preview page)
rather than an open-in-browser link, append `?download=1` to the
`webUrl` OneDrive gives you; both forms are handled fine by the site's
`file-chip` links since they simply open in a new tab.

---

## Part 5 — Configure the site

Open `app.js` and edit exactly three lines at the top:

```js
const CONFIG = {
  TEAM_NAME: "Your Team's Name",
  DATA_URL: "./data.json",                 // leave as-is if data.json lives in this repo
  FORM_URL: "https://forms.office.com/r/xxxxxxxxxx",
};
```

Delete the three demo entries in `data.json` and replace the file with
`[]` once your flow is live — or leave them in to sanity-check the layout
before your first real submission arrives.

---

## Part 6 — Deploy to GitHub Pages (under 5 minutes)

```bash
# 1. Create a new repo on GitHub first (github.com/new), then locally:
cd field-log-portal          # the folder containing index.html, app.js, styles.css, data.json

git init
git add .
git commit -m "Initial commit: field log portal"

git branch -M main
git remote add origin https://github.com/<your-username>/<repo-name>.git
git push -u origin main
```

Then in the GitHub repo:

1. **Settings** → **Pages** (left sidebar).
2. Under **Build and deployment** → **Source**: select **Deploy from a
   branch**.
3. **Branch**: `main`, folder `/ (root)` → **Save**.
4. Wait ~1 minute, refresh the page — GitHub shows your live URL:
   `https://<your-username>.github.io/<repo-name>/`

Every future update is just:

```bash
git add .
git commit -m "Update styling / config / etc."
git push
```

GitHub Pages redeploys automatically within about a minute of each push.
Because Power Automate commits directly to `data.json` in this same repo,
**every new form submission also triggers a redeploy** — no extra step
needed to "publish" new entries.

---

## Part 7 — Rollout checklist

- [ ] Microsoft Form built, set to org-only responses
- [ ] Power Automate flow tested end-to-end with a real submission
- [ ] GitHub fine-grained token created, scoped to this repo only,
      `Contents: Read and write`
- [ ] `app.js` CONFIG updated with real `TEAM_NAME`, `DATA_URL`, `FORM_URL`
- [ ] Demo entries removed (or kept intentionally) from `data.json`
- [ ] Repo pushed, GitHub Pages enabled, live URL confirmed
- [ ] Live URL shared with the team, plus the direct Form link as backup

## Notes on ongoing cost

Everything here runs on free tiers: GitHub Pages (free for public repos),
Microsoft Forms/OneDrive/Power Automate (included in Office 365
Education), and the GitHub Contents API (no cost, subject to GitHub's
standard API rate limits — far more than a daily-standup use case will
ever hit). The one thing to actively manage is the GitHub token's
expiration date, since fine-grained tokens are capped at a max lifetime
and need manual renewal.