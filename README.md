# Daily Ease — Daily Work Toolkit

A lightweight, 100% browser-native productivity workspace built with vanilla HTML, CSS, and JavaScript. Designed to streamline everyday work operations with zero backend dependencies and automatic local persistence.

---

## Utilities Included

### 1. Calculator (`Standard` + `Percentage`)
- **Standard Calculator**:
  - Full arithmetic (`+`, `−`, `×`, `÷`) with standard operator precedence (`^` > `×`/`÷` > `+`/`−`).
  - Extended functions: percentage (`%`), square (`x²`), square root (`√`), power (`xʸ`), reciprocal (`1/x`), sign toggle (`+/−`), decimal support, clear (`C`), and backspace (`⌫`).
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

### 4. Text Formatter
- One-click formatting tools: `UPPERCASE`, `lowercase`, `Title Case`, **Remove Extra Spaces**, **Remove Duplicate Lines**, and **Remove Blank Lines**.
- Dual-pane Original vs. Formatted view with live character and word counters and one-click copy.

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
