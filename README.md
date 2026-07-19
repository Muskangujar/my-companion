# Companion App

A transparent, always-on-top desktop companion that lives at the edge of your screen. She walks in, delivers a reminder, and walks back out — no clicks needed.

![Companion Preview](renderer/assets/avatar-front.png)

---

## Features

| Feature | What it does |
|---|---|
| **Water Reminder** | Reminds you to drink water every 2 hours (configurable) |
| **Battery Alert** | Warns you when your battery drops below a threshold |
| **Break Reminder** | Nudges you to stretch after continuous screen time |
| **Teams Calendar** | Alerts you before upcoming meetings (requires Azure AD setup) |

She runs silently in your **System Tray** — close the window and she stays in the background. Right-click the tray icon to quit.

---

## Quick Start

### 1. Install dependencies

```bash
npm install
```

### 2. Run in development mode

```bash
npm start
```

### 3. Package as a standalone `.exe`

```bash
npm run build
```

Your packaged app will be at `Companion-win32-x64/Companion.exe`. Double-click it to run!

**Auto-start on boot:** Press `Win + R`, type `shell:startup`, and drop a shortcut to `Companion.exe` in there.

---

## Use Your Own Avatar

The companion uses two PNG images for her walk-in/walk-out animation. To use your own character:

1. Open the `renderer/assets/` folder.
2. Replace these two files with your own images:

| File | Purpose | Recommended Size |
|---|---|---|
| `avatar-front.png` | Shown when she walks in and delivers the message | ~260×520 px (portrait, transparent background) |
| `avatar-back.png` | Shown when she turns around and walks away | ~260×520 px (portrait, transparent background) |

### Tips for best results
- Use **transparent PNG** files (no solid background).
- Keep both images the **same dimensions** so the swap looks smooth.
- The avatar is rendered at `132px` wide — taller images work great (the aspect ratio is preserved).
- If you only have one image, just use the same file for both — she'll still walk in and out, just without the turn-around effect.

### Adjusting avatar position

Edit `renderer/styles.css` and find the `.companion-wrap` rule:

```css
.companion-wrap {
  bottom: 10px;   /* distance from bottom of screen */
  right: 26px;    /* distance from right edge */
  width: 132px;   /* avatar display width */
}
```

---

## Configuration

All settings live in `config.json` at the project root:

```json
{
  "waterIntervalMinutes": 120,
  "breakAfterMinutes": 90,
  "batteryThreshold": 20,
  "calendar": {
    "clientId": "",
    "tenantId": ""
  }
}
```

| Setting | Default | What it controls |
|---|---|---|
| `waterIntervalMinutes` | `120` | How often (in minutes) she reminds you to drink water |
| `breakAfterMinutes` | `90` | How many minutes of continuous work before she suggests a break |
| `batteryThreshold` | `20` | Battery percentage at which she warns you to plug in |
| `calendar.clientId` | `""` | Your Azure AD App Client ID (for Teams calendar) |
| `calendar.tenantId` | `""` | Your Azure AD Tenant ID (for Teams calendar) |

> **Note:** After changing `config.json`, restart the app for changes to take effect. If you packaged the `.exe`, rebuild with `npm run build`.

---

## Teams Calendar Setup (Optional)

To connect your work calendar:

1. Go to [Azure Portal](https://portal.azure.com) → **Azure Active Directory** → **App registrations** → **New registration**.
2. Set a name (e.g., "Companion App").
3. Under **Supported account types**, select your org's directory.
4. Under **Redirect URI**, add `http://localhost` as a **Mobile and desktop** redirect.
5. Go to **API permissions** → **Add a permission** → **Microsoft Graph** → **Delegated** → select `Calendars.Read`.
6. Go to **Authentication** → enable **Allow public client flows**.
7. Copy the **Application (client) ID** and **Directory (tenant) ID** into your `config.json`.
8. On first launch, check your terminal for a login code — go to `https://microsoft.com/devicelogin` and enter it.

---

## Project Structure

```
companion-app/
├── config.json              # Your settings
├── main.js                  # Electron main process — window, tray, monitors
├── preload.js               # Secure IPC bridge
├── package.json
│
├── services/                # Background monitors (run in main process)
│   ├── waterMonitor.js
│   ├── batteryMonitor.js
│   ├── breakMonitor.js
│   └── calendarMonitor.js
│
└── renderer/                # UI (runs in Electron's Chromium)
    ├── index.html
    ├── renderer.js          # Listens for IPC notifications
    ├── notifications.js     # Avatar walk-in animation sequence
    ├── avatar.js            # Walk/turn/peek controls
    ├── speechBubble.js      # Speech bubble show/hide
    ├── helpers.js            # Utility functions
    ├── styles.css
    ├── animations.css
    └── assets/
        ├── avatar-front.png # ← Replace with your own!
        └── avatar-back.png  # ← Replace with your own!
```

---

## Security

- **Runs 100% locally.** No data is sent anywhere. Battery, idle time, and timers are all checked on your machine.
- **Context isolation is ON.** The renderer (web page) cannot access Node.js or your filesystem.
- **Calendar tokens are session-only.** OAuth tokens are stored in memory and are lost when the app quits. No tokens are saved to disk.

---

## License

MIT
