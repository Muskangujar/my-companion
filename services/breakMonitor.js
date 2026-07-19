// Break monitor — tracks continuous active screen time.
// Uses Electron's powerMonitor.getSystemIdleTime() to detect when the user
// has been working without a break. Triggers a reminder after the configured
// number of continuous active minutes.

const { powerMonitor } = require("electron");

let timer = null;
let continuousActiveMinutes = 0;
let reminderSent = false;

// If the user has been idle for this many seconds, we consider them "on a break"
const IDLE_THRESHOLD_SECONDS = 5 * 60; // 5 minutes

function start(mainWindow, config) {
  const breakAfter = config.breakAfterMinutes || 90;

  // Check every 60 seconds
  timer = setInterval(() => {
    if (!mainWindow || mainWindow.isDestroyed()) return;

    const idleSeconds = powerMonitor.getSystemIdleTime();

    if (idleSeconds >= IDLE_THRESHOLD_SECONDS) {
      // User took a break — reset tracking
      continuousActiveMinutes = 0;
      reminderSent = false;
      return;
    }

    // User is active
    continuousActiveMinutes++;

    if (continuousActiveMinutes >= breakAfter && !reminderSent) {
      reminderSent = true;

      const hours = Math.floor(continuousActiveMinutes / 60);
      const mins = continuousActiveMinutes % 60;
      const timeStr = hours > 0
        ? `${hours}h ${mins}m`
        : `${mins} minutes`;

      mainWindow.webContents.send("companion:notify", {
        tag: "Health",
        message: `You've been working for ${timeStr} straight — time for a stretch!`
      });
    }
  }, 60 * 1000);
}

function stop() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
  continuousActiveMinutes = 0;
  reminderSent = false;
}

module.exports = { start, stop };
