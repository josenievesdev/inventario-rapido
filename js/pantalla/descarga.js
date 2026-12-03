/* Descarga de la copia de respaldo. */
(function (App) {
  "use strict";

  const { buscar, crear } = App.dom;

  function montar() {
    buscar("#descargar").addEventListener("click", descargar);
  }

  function descargar() {
    const productos = App.consultas.ordenar(App.inventario.todos()).reverse();
    if (!productos.length) {
      App.mensajes.nota("Sin productos para descargar");
      return;
    }
    const direccion = URL.createObjectURL(new Blob([App.csv.crear(productos)], { type: "text/csv;charset=utf-8" }));
    crear("a", { href: direccion, download: "inventario-" + App.csv.fecha(new Date().toISOString()).slice(0, 10) + ".csv" }).click();
    setTimeout(() => URL.revokeObjectURL(direccion), 5000);
    App.mensajes.bien("CSV descargado");
  }

  App.descarga = { montar };
})(globalThis.App = globalThis.App || {});
