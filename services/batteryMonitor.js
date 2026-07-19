// Battery monitor — polls system battery level every 60 seconds.
// Uses PowerShell to read battery status on Windows.
// Triggers a notification when battery drops below the configured threshold.

const { exec } = require("child_process");

let timer = null;
let lastAlertLevel = null; // Prevent repeated alerts at the same level

function getBatteryLevel() {
  return new Promise((resolve) => {
    exec(
      "powershell -NoProfile -Command \"(Get-CimInstance -ClassName Win32_Battery).EstimatedChargeRemaining\"",
      { timeout: 5000 },
      (error, stdout) => {
        if (error) {
          resolve(null);
          return;
        }
        const level = parseInt(stdout.trim(), 10);
        resolve(Number.isNaN(level) ? null : level);
      }
    );
  });
}

function isCharging() {
  return new Promise((resolve) => {
    exec(
      "powershell -NoProfile -Command \"(Get-CimInstance -ClassName Win32_Battery).BatteryStatus\"",
      { timeout: 5000 },
      (error, stdout) => {
        if (error) {
          resolve(false);
          return;
        }
        // BatteryStatus 2 = AC connected / charging
        const status = parseInt(stdout.trim(), 10);
        resolve(status === 2);
      }
    );
  });
}

function start(mainWindow, config) {
  const threshold = config.batteryThreshold || 20;

  timer = setInterval(async () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;

    const charging = await isCharging();
    if (charging) {
      lastAlertLevel = null; // Reset when plugged in
      return;
    }

    const level = await getBatteryLevel();
    if (level === null) return;

    // Alert at threshold and at 10%, but don't repeat the same level
    if (level <= threshold && lastAlertLevel !== level) {
      lastAlertLevel = level;

      let urgency = "";
      if (level <= 10) {
        urgency = "Seriously, plug in now!";
      } else {
        urgency = "Might want to plug in soon.";
      }

      mainWindow.webContents.send("companion:notify", {
        tag: "System",
        message: `Battery's at ${level}%. ${urgency}`
      });
    }

    // Reset alert if battery goes back up (e.g. plugged in briefly)
    if (level > threshold) {
      lastAlertLevel = null;
    }
  }, 60 * 1000); // Check every 60 seconds
}

function stop() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}

module.exports = { start, stop };
