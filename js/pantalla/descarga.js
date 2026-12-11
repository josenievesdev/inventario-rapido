/* Descargas: la copia de respaldo y las diferencias con Siigo para el contador. Nada se escribe en Siigo. */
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

  function bajar(texto, nombre) {
    const nombreArchivo = nombre + "-" + App.csv.fecha(new Date().toISOString()).slice(0, 10) + ".csv";
    if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Filesystem) {
      bajarAndroid(texto, nombreArchivo);
      return;
    }
    const direccion = URL.createObjectURL(new Blob(["\ufeff" + texto], { type: "text/csv;charset=utf-8" }));
    crear("a", { href: direccion, download: nombreArchivo }).click();
    setTimeout(() => URL.revokeObjectURL(direccion), 5000);
  }

  async function bajarAndroid(texto, nombreArchivo) {
    try {
      const Filesystem = window.Capacitor.Plugins.Filesystem;
      const Share = window.Capacitor.Plugins.Share;
      await Filesystem.writeFile({
        path: nombreArchivo,
        data: btoa(unescape(encodeURIComponent("\ufeff" + texto))),
        directory: "CACHE"
      });
      if (Share) {
        const resultado = await Filesystem.getUri({ path: nombreArchivo, directory: "CACHE" });
        await Share.share({
          title: "Descargar " + nombreArchivo,
          text: "Archivo CSV generado por Inventario",
          url: resultado.uri,
          dialogTitle: "Compartir o guardar CSV"
        });
      }
    } catch (error) {
      console.error("Descarga Android:", error);
      App.mensajes.nota("No se pudo crear el archivo CSV en Android");
    }
  }

  App.descarga = { montar };
})(globalThis.App = globalThis.App || {});
