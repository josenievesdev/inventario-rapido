/*
 * Precios de venta como se sacan en el almacén: compra × IVA × ganancia.
 * Cada precio sale de la compra, no del anterior: el de 20 % no se calcula sobre el de 30 %.
 */
(function (App) {
  "use strict";

  // Hasta 1 % de distancia con el precio de Siigo se toma como el mismo precio (Siigo suele tenerlo redondeado).
  const TOLERANCIA = 0.01;

  /** compra × (1 + IVA) × (1 + ganancia), en pesos enteros; null si no hay compra. */
  function conGanancia(compra, porcentaje, iva = App.ajustes.iva) {
    if (typeof compra !== "number" || !Number.isFinite(compra)) return null;
    return Math.round(compra * (1 + iva / 100) * (1 + porcentaje / 100));
  }

  /**
   * Un precio por cada ganancia de los ajustes, junto al de Siigo con que se compara.
   * preciosSiigo y listas vienen del catálogo, en el mismo orden.
   * [{ porcentaje, calculado, siigo, lista, cuadra }]; cuadra es null si falta alguno de los dos.
   */
  function deVenta(compra, preciosSiigo = [], listas = []) {
    return App.ajustes.ganancias.map(({ porcentaje, lista }) => {
      const k = lista - 1;
      const calculado = conGanancia(compra, porcentaje);
      const siigo = typeof preciosSiigo[k] === "number" ? preciosSiigo[k] : null;
      const cuadra = calculado === null || siigo === null ? null : Math.abs(calculado - siigo) <= Math.max(1, siigo * TOLERANCIA);
      return { porcentaje, calculado, siigo, lista: listas[k] ? listas[k].nombre : "Precio " + lista, cuadra };
    });
  }

  App.precios = { conGanancia, deVenta };
})(globalThis.App = globalThis.App || {});
