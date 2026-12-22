const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("waystoneNative", {
  connect: (payload) => ipcRenderer.invoke("waystone-beyond-connect", payload),
  send: (payload) => ipcRenderer.invoke("waystone-beyond-send", payload),
  openSheets: (ids) => ipcRenderer.invoke("waystone-beyond-open-sheets", ids),
  close: () => ipcRenderer.invoke("waystone-beyond-close"),
});
