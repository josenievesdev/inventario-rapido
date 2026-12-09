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
    const direccion = URL.createObjectURL(new Blob([texto], { type: "text/csv;charset=utf-8" }));
    crear("a", { href: direccion, download: nombre + "-" + App.csv.fecha(new Date().toISOString()).slice(0, 10) + ".csv" }).click();
    setTimeout(() => URL.revokeObjectURL(direccion), 5000);
  }

  App.descarga = { montar };
})(globalThis.App = globalThis.App || {});
