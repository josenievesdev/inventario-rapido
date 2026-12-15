/* Descargas: la copia de respaldo, las diferencias con Siigo para el contador y la plantilla de Siigo llena. Nada se escribe en Siigo. */
(function (App) {
  "use strict";

  const { buscar, crear } = App.dom;

  function montar() {
    buscar("#descargar").addEventListener("click", descargar);
    buscar("#descargar-diferencias").addEventListener("click", descargarDiferencias);
  }

  function descargar() {
    const productos = App.consultas.ordenar(App.inventario.todos()).reverse();
    if (!productos.length) {
      App.mensajes.nota("Sin productos para descargar");
      return;
    }
    bajar(App.csv.crear(productos), "inventario");
    App.mensajes.bien("CSV descargado");
  }

  /** Lo que no cuadra con Siigo, para que el contador haga el ajuste en Siigo. */
  function descargarDiferencias() {
    const copia = App.frente.catalogo();
    if (!copia) {
      App.mensajes.nota("Aún no hay copia de Siigo en este equipo: actualízala en Siigo (F2)");
      return;
    }
    const contados = App.inventario.todos();
    const filas = App.catalogo.diferencias(copia, contados);
    if (!filas.length) {
      App.mensajes.nota(contados.length ? "Todo lo contado cuadra con Siigo" : "Aún no hay productos contados");
      return;
    }
    bajar(App.csv.diferencias(filas, copia.bodegas), "diferencias-siigo");
    const desde = App.csv.fecha(copia.fecha).slice(0, 16);
    App.mensajes.bien(filas.length + (filas.length === 1 ? " diferencia" : " diferencias") + (desde ? " con la copia de Siigo del " + desde : ""));
  }

  /** contenido: el texto de un CSV o los bytes de un archivo (la plantilla de Excel llena). Al nombre se le agrega la fecha. */
  function bajar(contenido, nombre, { tipo = "text/csv;charset=utf-8", extension = "csv" } = {}) {
    const nombreArchivo = nombre + "-" + App.csv.fecha(new Date().toISOString()).slice(0, 10) + "." + extension;
    if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Filesystem) {
      bajarAndroid(contenido, nombreArchivo);
      return;
    }
    const direccion = URL.createObjectURL(new Blob([contenido], { type: tipo }));
    crear("a", { href: direccion, download: nombreArchivo }).click();
    setTimeout(() => URL.revokeObjectURL(direccion), 5000);
  }

  function base64(contenido) {
    if (typeof contenido === "string") return btoa(unescape(encodeURIComponent(contenido)));
    let binario = "";
    for (let i = 0; i < contenido.length; i += 0x8000) binario += String.fromCharCode(...contenido.subarray(i, i + 0x8000));
    return btoa(binario);
  }

  async function bajarAndroid(contenido, nombreArchivo) {
    try {
      const Filesystem = window.Capacitor.Plugins.Filesystem;
      const Share = window.Capacitor.Plugins.Share;
      await Filesystem.writeFile({
        path: nombreArchivo,
        data: base64(contenido),
        directory: "CACHE"
      });
      if (Share) {
        const resultado = await Filesystem.getUri({ path: nombreArchivo, directory: "CACHE" });
        await Share.share({
          title: "Descargar " + nombreArchivo,
          text: "Archivo generado por Inventario",
          url: resultado.uri,
          dialogTitle: "Compartir o guardar el archivo"
        });
      }
    } catch (error) {
      console.error("Descarga Android:", error);
      App.mensajes.nota("No se pudo crear el archivo en Android");
    }
  }

  App.descarga = { montar, bajar };
})(globalThis.App = globalThis.App || {});
