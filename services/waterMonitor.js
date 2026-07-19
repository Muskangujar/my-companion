// Water reminder — fires every `waterIntervalMinutes` from config.
// Sends a companion:notify IPC event to the renderer.

let timer = null;

function start(mainWindow, config) {
  const intervalMs = (config.waterIntervalMinutes || 120) * 60 * 1000;

  timer = setInterval(() => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("companion:notify", {
        tag: "Health",
        message: "Time for some water! You've been at it for a while."
      });
    }
  }, intervalMs);
}

function stop() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}

module.exports = { start, stop };
