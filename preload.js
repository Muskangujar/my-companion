// Preload script — secure IPC bridge between main process monitors and renderer.
// contextIsolation is ON, nodeIntegration is OFF.
// Only exposes a single onNotify callback to the renderer.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("companionAPI", {
  onNotify: (callback) => {
    ipcRenderer.on("companion:notify", (_event, data) => {
      callback(data);
    });
  }
});
