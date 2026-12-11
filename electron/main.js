"use strict";

const { app, BrowserWindow, shell } = require("electron");
const path = require("path");

function crearVentana() {
  const ventana = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 940,
    minHeight: 600,
    autoHideMenuBar: true,
    icon: path.join(__dirname, "..", "img", "icono.png"),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  ventana.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\/docs\.google\.com\/spreadsheets\/d\/[\w-]+\/edit/.test(url)) {
      shell.openExternal(url);
      return { action: "deny" };
    }
    return { action: "deny" };
  });

  ventana.loadFile(path.join(__dirname, "..", "index.html"));
}

app.whenReady().then(crearVentana);

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) crearVentana();
});
