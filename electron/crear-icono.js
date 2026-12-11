"use strict";

const fs = require("fs");
const path = require("path");
const sharp = require("sharp");
const pngToIco = require("png-to-ico").default;

const raiz = path.join(__dirname, "..");
const svg = fs.readFileSync(path.join(raiz, "img", "icono.svg"));

async function crear() {
  const png256 = await sharp(svg).resize(256, 256).png().toBuffer();
  fs.writeFileSync(path.join(raiz, "img", "icono.png"), png256);
  fs.writeFileSync(path.join(raiz, "img", "icono.ico"), await pngToIco([png256]));

  const tamanos = {
    "mipmap-mdpi": 48,
    "mipmap-hdpi": 72,
    "mipmap-xhdpi": 96,
    "mipmap-xxhdpi": 144,
    "mipmap-xxxhdpi": 192
  };

  for (const [carpeta, tamano] of Object.entries(tamanos)) {
    const destino = path.join(raiz, "android", "app", "src", "main", "res", carpeta);
    if (!fs.existsSync(destino)) continue;
    const png = await sharp(svg).resize(tamano, tamano).png().toBuffer();
    fs.writeFileSync(path.join(destino, "ic_launcher.png"), png);
    fs.writeFileSync(path.join(destino, "ic_launcher_round.png"), png);
    fs.writeFileSync(path.join(destino, "ic_launcher_foreground.png"),
      await sharp(svg).resize(tamano * 3, tamano * 3).png().toBuffer());
  }

  const fondo = path.join(raiz, "android", "app", "src", "main", "res", "values", "ic_launcher_background.xml");
  fs.writeFileSync(fondo, '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#CFE16F</color>\n</resources>\n');
}

crear().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
