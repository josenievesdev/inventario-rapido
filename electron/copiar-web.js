"use strict";

const fs = require("fs");
const path = require("path");

const origen = path.join(__dirname, "..");
const destino = path.join(origen, "dist-web");
const carpetas = ["css", "img", "js"];

fs.rmSync(destino, { recursive: true, force: true });
fs.mkdirSync(destino, { recursive: true });

for (const nombre of ["index.html", ...carpetas]) {
  fs.cpSync(path.join(origen, nombre), path.join(destino, nombre), { recursive: true });
}
