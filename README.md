# Daily Ease — Daily Work Toolkit

A lightweight, 100% browser-native productivity workspace built with vanilla HTML, CSS, and JavaScript. Designed to streamline everyday work operations with zero backend dependencies and automatic local persistence.

---

## Utilities Included

### 1. Calculator (`Standard` + `Percentage`)
- **Standard Calculator**:
  - Full arithmetic (`+`, `−`, `×`, `÷`) with standard operator precedence (`^` > `×`/`÷` > `+`/`−`).
  - Extended functions: percentage (`%`), square (`x²`), square root (`√`), power (`xʸ`), reciprocal (`1/x`), sign toggle (`+/−`), decimal support, clear (`C`), and backspace (`⌫`).
  - **Direct Paste Support**: Paste formatted numbers (`1,250.50`, `$99.95`, `15%`) or expressions (`120 + 45 * 2`) directly into the display slot (`Ctrl+V` or the **Paste** button).
  - Continuous calculations, secondary expression history display, meaningful error handling (division by zero, negative square roots, overflow), and full keyboard shortcuts (`0-9`, `+ - * / ^ %`, `Enter`, `Backspace`, `Esc`).
- **Percentage Calculator**:
  - **X% of a Number** (e.g., 15% of 240)
  - **What % is X of Y** (e.g., 45 out of 180)
  - **% Increase / Decrease** between original and new values with change badges

### 2. Time-Zone Converter & Multi-Zone Send Window Board
- Instant conversion across major global time zones (`IST`, `ET`, `CT`, `PT`, `GMT`, `UTC`, `MT`, `UK`, `CET`, `SGT`, `JST`, `AET`).
- Automatic Daylight Saving Time (DST) handling via `Intl.DateTimeFormat`.
- **Multi-Zone Send Window Board**: Compare scheduled campaign send times across multiple pinned delivery regions simultaneously (`IST`, `EST`, `CST`, `PST`, plus custom pinned zones saved in `localStorage`).
- **Quick Send Windows & Suitability Indicators**: One-click send window presets (`9:00 AM ET`, `11:00 AM ET`, `2:00 PM ET`, `6:00 PM IST`), `Business Window` / `Shoulder Window` / `Off-Hours` indicators, and **Copy All Send Times**.
- One-click **Set to Now**, **Swap** source/target zones, day/hour difference badges, and **Copy Result**.

### 3. Email Writer
- Ready-made templates: *Professional Follow-up*, *Task Update*, *Issue Escalation*, *Support Ticket*, *Request for Information*, and *General Professional Email*.
- Tone presets: **Professional**, **Polite**, **Friendly**, and **Short & Crisp**.
- Live editable subject & body preview, word/character counter, and one-click **Copy Email**.

### 4. Work Text & Campaign Formatter (HTML Email Creative Renderer)
- **3-Mode Formatted Output**:
  - **Visual Preview**: Renders complete HTML email creatives inside an isolated sandboxed iframe preserving `<style>` CSS, inline CSS, colors, background colors/images, fonts, alignment, spacing, tables, CTA buttons, clickable links, and Outlook/Mailchimp/HubSpot/SFMC patterns—with **Desktop**, **Mobile**, **Full Width**, and **Refresh Preview** controls.
  - **Clean Text**: Strips HTML tags, CSS, Outlook comments, and MSO metadata while preserving paragraph/table spacing, decoding entities, and annotating embedded images.
  - **HTML Source**: Displays cleanly indented, syntax-highlighted HTML source without mutating the original pasted code.
- **Clean & Case**: Live **Smart Clean** (default active on paste — strips zero-width chars, normalizes curly quotes and spaces, fixes sentence starts), `Sentence case`, `Title Case`, `UPPERCASE`, `lowercase`, **Remove Extra Spaces**, **Remove Blank Lines**, and **Deduplicate Lines**.
- **Email & Campaign Ops**: **Strip HTML** (converts HTML to clean plain text with `[Image: ...]` markers, renders a **Live HTML Preview** inside a safe sandboxed frame preserving colors, CSS, spacing, tables, and pictures with **Desktop / Mobile 375px** toggle, AND opens a live **Images in HTML Code** QA gallery with thumbnails, `alt`-text warnings, dimensions, and URL copy), **Extract Emails** (unique list), **Extract URLs** (for campaign QA), **Comma List**, **Bullet List**, and **Sort A–Z**.
- **Live Find & Replace**: Real-time find-and-replace bar with match counter and `Match case` toggle, plus a **Load Ops Sample** tester and one-click copy.

### 5. Weekly Campaign & Quality Checklist (Mon–Sat)
- **Two Dedicated Views**:
  - **Weekly Tasks**: Spreadsheet-style Monday–Saturday checklist pre-loaded with sample campaign operations tasks (editable and deletable).
  - **Quality Checks**: Dedicated Monday–Saturday pre-send and technical verification checklist (*test email receipt*, *SPF/DKIM/DMARC authentication*, *sender/subject/content review*, and *campaign links & send settings*).
- **Features**:
  - Add, inline-edit, and delete tasks or quality checks.
  - Color-coded **Priorities** (`High`, `Medium`, `Low`), **Frequencies** (`Daily`, `Weekly`, `Mon/Wed/Fri`, `Tue/Thu`, `Before sending`, `As Needed`), and custom **Categories**.
  - Custom elevated dropdown UI across all category, priority, frequency, and daily status controls.
  - Per-row `Weekly %` (`Done ÷ applicable days`, excluding `N/A`) and live summary cards (`Total`, `Completed`, `Pending`, `Overall Weekly Completion %`).
  - **One-Click EOD Status Summary & Preview**: Instant **Copy EOD Summary** for Slack, Teams, or Email covering both Weekly Tasks and Quality Checks, with an expandable preview and day switcher (`Mon`–`Sat`).
  - **CSV Report Export**: One-click Excel-friendly UTF-8 CSV download (`Export CSV`) containing all Mon–Sat task and quality check rows plus weekly completion summary totals.
  - **Today Column Highlight & Automatic Monday Weekly Reset**: Highlights today's weekday column, persists data in `localStorage` (`dailyWorkToolkit.weeklyChecklist.v2`), and automatically resets all `Mon`–`Sat` statuses to `Not Done` every Monday while preserving all task/check details and custom categories.

---

## Project Structure

```text
daily-work-toolkit/
├── index.html          # Application layout and all 5 utility panels
├── styles.css          # Responsive design system, themes, and custom dropdown UI
├── README.md           # Project documentation
└── js/
    ├── app.js          # Tab navigation, keyboard support, and initialization
    ├── utils.js        # Toast notifications, clipboard copy, and number formatting
    ├── percentage.js   # Standard Calculator & Percentage Calculator engines
    ├── timezone.js     # Time-Zone Converter with DST calculation
    ├── email.js        # Email template generator and tone presets
    ├── formatter.js    # Text case and whitespace normalization tools
    └── checklist.js    # Weekly Tasks & Quality Checks with Monday auto-reset
```

---

## Getting Started

1. Clone or download this repository:
   ```bash
   git clone https://github.com/rahulk-code/Daily-ease-.git
   ```
2. Open `index.html` directly in any modern web browser (no build step or server required).

---

## Browser Storage & Privacy

All checklist tasks, quality checks, categories, statuses, and active tab state are stored locally in your browser's `localStorage`. Nothing is sent to any external server.

---

## Multi-User Platform & Authentication Architecture

### Production Database (PostgreSQL) & Local Fallback (SQLite)
When `DATABASE_URL` is configured, the backend connects to **Managed PostgreSQL** (`pg` pool with private-networking detection for `.railway.internal` and SSL support for external endpoints) and executes forward versioned migrations in `server/migrations/pg/`. When `DATABASE_URL` is omitted locally, it uses SQLite (`data/ops_platform.db` via `node:sqlite`):
- `schema_migrations`: versioned migration tracking (`version`, `name`, `checksum`, `applied_at`)
- `users`: `id`, `username` (case-insensitive unique index), `full_name`, `password_hash` (`bcryptjs`), `email`, `role` (`Admin` | `User`), `is_active`, `must_change_password`, `created_at`, `updated_at`, `last_login`
- `user_preferences`: `id`, `user_id` (FK -> `users.id`), `theme_preference`, `dashboard_preferences` (`JSONB`), `other_user_settings` (`JSONB`), `created_at`, `updated_at`
- `user_saved_data`: `id`, `user_id` (FK -> `users.id`), `module_name`, `data_title`, `saved_content` (`JSONB`), `created_at`, `updated_at`
- `sessions`: `id`, `user_id` (FK -> `users.id`), `csrf_token`, `remember_me`, `expires_at`, `created_at`
- `login_attempts`: `key`, `attempts`, `locked_until`, `updated_at`
- `backup_snapshots`: `id`, `backup_type`, `filename`, `row_counts`, `payload_json`, `checksum_sha256`, `size_bytes`, `status`, `error_message`, `created_by`, `created_at`

### Authentication Flow
1. Unauthenticated requests to `/` or `/index.html` redirect to `/login.html`.
2. Passwords are verified with `bcryptjs` (cost 12) and protected by per-user/IP rate limiting (5 failed attempts trigger a 15-minute lockout).
3. Accounts provisioned with a temporary password (`must_change_password = 1`) are required to set a personal password on first login before accessing workspace data or Admin APIs.
4. Successful login issues an `HttpOnly`, `SameSite=Lax`, HMAC-signed (`SESSION_SECRET`) session cookie (`ops_session`) and returns a per-session `csrfToken` stored in memory by `js/auth-client.js` and sent via `X-CSRF-Token` on all mutating API requests.
5. All `/api/data/:module` endpoints enforce `req.user.id` ownership at the database query layer.

### Setup, Initial Admin Creation & Password Reset
1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy environment template:
   ```bash
   cp .env.example .env
   ```
3. Apply database migrations & start the server:
   ```bash
   npm run db:migrate
   npm start
   ```
   The app listens on `http://localhost:8080` by default (override with `PORT`).
4. **Initial Admin Account Creation**:
   - When `npm start` or `npm run init-admin` runs and no `Admin` account exists yet, an initial `admin` user is created with a cryptographically random temporary password printed once to the server console and `must_change_password = 1` enforced on first login.
   - Re-running `npm run init-admin` will never overwrite or duplicate an existing Admin account.
   - Alternatively, you can create an admin explicitly with `npm run create-admin -- <username> "<Full Name>" <password>`.
5. **Admin Password Reset Procedure**:
   - If an Admin password is forgotten, run:
     ```bash
     npm run reset-admin
     ```
     This generates a new temporary password, invalidates prior sessions, and requires a password change on next login.

### Cloud Deployment (Railway + Managed PostgreSQL)
1. **Provision Services on Railway**:
   - Create a Railway project from `https://github.com/rahulk-code/Daily-ease-.git` (branch `main`).
   - Add a **PostgreSQL** service in the same Railway project.
   - Configure `DATABASE_URL` on the app service using Railway's private internal reference: `${{Postgres.DATABASE_URL}}` (private `.railway.internal` traffic stays inside the private network).
2. **Required Environment Variables** (see `.env.example`):
   - `NODE_ENV=production`
   - `PORT=8080`
   - `DATABASE_URL=${{Postgres.DATABASE_URL}}`
   - `SESSION_SECRET=<64-char random hex>`
   - `COOKIE_SECURE=true`
   - `ENABLE_AUTO_BACKUP=true`
   - `BACKUP_RETENTION_DAYS=30`
   - `ALERT_WEBHOOK_URL=<optional Slack/Discord webhook for errors & failed backups>`
3. **Automated Build, Migrations & Availability**:
   - Configured via `railway.toml` and `Dockerfile`:
     - Build: `DOCKERFILE` (`node:24-alpine` + `postgresql16-client`)
     - Pre-deploy migrations: `npm run db:migrate`
     - Start: `npm start`
     - Health check: `GET /healthz` (verifies HTTP + live PostgreSQL connectivity)
     - Restart policy: `ON_FAILURE` (up to 5 retries)
   - CI checks run automatically on pushes/PRs to `main` via `.github/workflows/ci.yml`.
4. **Migrate Existing Local SQLite Data to Railway PostgreSQL**:
   ```bash
   # Use Railway Public PostgreSQL URL temporarily for one-time upload:
   DATABASE_URL="postgresql://..." npm run db:migrate-from-sqlite
   ```
   This automatically takes a pre-migration SQLite snapshot first, copies `users`, `user_preferences`, `user_saved_data`, and valid sessions inside an atomic transaction, resyncs PostgreSQL sequences, and verifies exact row counts & foreign keys.

### Automated Backups & Restoration
- **Automated Daily Snapshots**: When running continuously, the built-in scheduler creates daily checksummed snapshots in `backup_snapshots` (pruned to `BACKUP_RETENTION_DAYS`, minimum 7 recent backups retained) and sends alerts to `ALERT_WEBHOOK_URL` on failure.
- **Off-Platform `pg_dump` Backup**: `.github/workflows/nightly-backup.yml` runs daily at 02:00 UTC when GitHub variable `ENABLE_GITHUB_PG_BACKUP=true` and secret `DATABASE_URL` are set.
- **CLI Backup & Restore**:
  ```bash
  npm run backup:run
  npm run backup:restore -- path/to/ops_snapshot.json [--confirm-overwrite]
  ```
- **Rollback**: Use Railway Dashboard -> Deployments -> Rollback to a previous immutable image, or revert the commit on `main`. None of the forward migrations in `server/migrations/pg/` drop existing user tables.

### Monthly Maintenance Checklist
- Download and test-restore the latest backup snapshot in an empty staging DB (`npm run backup:restore`).
- Review active users in **Admin Dashboard** (deactivate departed employees).
- Review Railway database storage & memory metrics and deployment logs.
- Rotate `SESSION_SECRET` periodically if needed (logs users out cleanly for re-authentication).

---

### Zero-Cost Hosting Architecture (Render Free + Neon Free PostgreSQL)
Configured via `render.yaml` and `.node-version` (`24`):
- **Application Hosting:** Render Free Web Service (`runtime: node`, `plan: free`, `buildCommand: npm ci --omit=dev`, `startCommand: npm run start:prod`, `healthCheckPath: /healthz`).
- **Database:** Neon Free Managed PostgreSQL (`DATABASE_URL` with TLS/SNI enabled, `rejectUnauthorized: true` on `*.neon.tech`, `pg` pool tuned for scale-to-zero cold starts with 20s connect timeout + transparent single retry on idle compute wake errors).

#### Cold-Start Implications (Free Tier)
- **Render Free Web Service** spins down after ~15 minutes with no incoming requests. The next request triggers a container wake (~15–35 seconds).
- **Neon Free PostgreSQL** scales compute to zero after ~5 minutes of inactivity (~1–3 seconds to wake).
- User login sessions (`sessions` table) and saved data persist in Neon PostgreSQL across both Render sleeps and restarts. No artificial keep-alive traffic is used.

#### Migrating from Railway PostgreSQL to Neon (Zero Downtime / Rollback Safe)
1. Keep the existing Railway deployment running untouched as a rollback option.
2. Create a free Neon project & copy its connection string (`DATABASE_URL`).
3. Migrate data without modifying Railway:
   - **Option A (CLI PG-to-PG):**
     ```bash
     SOURCE_DATABASE_URL="<Railway Public PG URL>" TARGET_DATABASE_URL="<Neon PG URL>" npm run db:migrate-pg-to-pg
     ```
   - **Option B (UI Snapshot Restore):** Export a JSON snapshot in Admin Dashboard (`GET /api/admin/backups/:id/download`) and restore it on the Render Admin Dashboard (**Restore Snapshot JSON**).
4. Set `DATABASE_URL` and deploy via `render.yaml` Blueprint on Render.

#### External Backups & Restoration on Free Tier
- Neither Render Free nor Neon Free includes long-term automated daily snapshots.
- Configure **GitHub Actions Off-Platform Backups** (`.github/workflows/nightly-backup.yml`) by setting repository variable `ENABLE_GITHUB_PG_BACKUP=true` and secret `DATABASE_URL` (use Neon's direct/non-pooled URL) to generate daily `pg_dump` custom files + SHA-256 JSON snapshots retained for 30 days.
- Restore a `pg_dump` backup cleanly:
  ```bash
  pg_restore --clean --if-exists --no-owner --no-acl --dbname="$DATABASE_URL" ops_pg_backup_TIMESTAMP.dump
  ```
- Or restore a checksummed JSON snapshot:
  ```bash
  DATABASE_URL="<Neon PG URL>" npm run backup:restore -- path/to/ops_snapshot.json --confirm-overwrite
  ```
