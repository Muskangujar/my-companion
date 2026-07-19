const { app, BrowserWindow, screen, Tray, Menu, nativeImage } = require("electron");
const path = require("path");
const fs = require("fs");

// Services
const waterMonitor = require("./services/waterMonitor");
const batteryMonitor = require("./services/batteryMonitor");
const breakMonitor = require("./services/breakMonitor");
const calendarMonitor = require("./services/calendarMonitor");

let mainWindow = null;
let tray = null;

// ── Load Config ────────────────────────────────────────────────────────

function loadConfig() {
  try {
    const configPath = path.join(__dirname, "config.json");
    const raw = fs.readFileSync(configPath, "utf-8");
    return JSON.parse(raw);
  } catch (err) {
    console.error("[Companion] Could not load config.json, using defaults:", err.message);
    return {
      waterIntervalMinutes: 120,
      breakAfterMinutes: 90,
      batteryThreshold: 20,
      calendar: { clientId: "", tenantId: "" }
    };
  }
}

// ── Window ─────────────────────────────────────────────────────────────

function createWindow() {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  const appWidth = 420;

  mainWindow = new BrowserWindow({
    width: appWidth,
    height: height,
    x: width - appWidth,
    y: 0,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: true,
    skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  // Make the window click-through in the transparent areas
  mainWindow.setIgnoreMouseEvents(true, { forward: true });

  mainWindow.loadFile(path.join(__dirname, "renderer", "index.html"));

  mainWindow.on("close", (event) => {
    if (!app.isQuiting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

// ── System Tray ────────────────────────────────────────────────────────

function createTray() {
  try {
    const iconPath = path.join(__dirname, "renderer", "assets", "avatar-front.png");
    const icon = nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 });
    tray = new Tray(icon);
  } catch {
    // Fallback: create a simple colored square icon
    const fallback = nativeImage.createFromBuffer(
      Buffer.alloc(16 * 16 * 4, 0x8B) // Solid purple-ish square
    , { width: 16, height: 16 });
    tray = new Tray(fallback);
  }

  const contextMenu = Menu.buildFromTemplate([
    { label: "Show Companion", click: () => { if (mainWindow) mainWindow.show(); } },
    { type: "separator" },
    { label: "Quit", click: () => { app.isQuiting = true; app.quit(); } }
  ]);

  tray.setToolTip("Companion");
  tray.setContextMenu(contextMenu);

  tray.on("click", () => {
    if (mainWindow) mainWindow.show();
  });
}

// ── App Lifecycle ──────────────────────────────────────────────────────

app.whenReady().then(() => {
  const config = loadConfig();

  createWindow();
  createTray();

  // Start all monitors
  waterMonitor.start(mainWindow, config);
  batteryMonitor.start(mainWindow, config);
  breakMonitor.start(mainWindow, config);
  calendarMonitor.start(mainWindow, config);

  console.log("[Companion] All monitors started.");
  console.log(`  Water reminder: every ${config.waterIntervalMinutes} minutes`);
  console.log(`  Break reminder: after ${config.breakAfterMinutes} minutes of continuous work`);
  console.log(`  Battery alert: at ${config.batteryThreshold}%`);
  console.log(`  Calendar: ${config.calendar.clientId ? "configured" : "not configured (fill in config.json)"}`);
});

app.on("window-all-closed", () => {
  // Do not quit — stay in system tray
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

app.on("before-quit", () => {
  waterMonitor.stop();
  batteryMonitor.stop();
  breakMonitor.stop();
  calendarMonitor.stop();
});
