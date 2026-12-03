/* Números tal como se escriben en Colombia: 1.500 es mil quinientos y 12,5 es doce y medio. */
(function (App) {
  "use strict";

  const CON_MILES = /^[1-9]\d{0,2}(?:\.\d{3})+$|^[1-9]\d{0,2}(?:,\d{3})+$/; // 1.500   1.500.000
  const MILES_Y_COMA = /^\d{1,3}(?:\.\d{3})+,\d+$/;                         // 1.500,50
  const MILES_Y_PUNTO = /^\d{1,3}(?:,\d{3})+\.\d+$/;                        // 1,500.50
  const SIMPLE = /^(?:\d+[.,]?\d*|[.,]\d+)$/;                               // 1500   12,5   12.5

  const formato = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 2, useGrouping: true });
  const corto = new Intl.NumberFormat("es-CO", { notation: "compact", maximumFractionDigits: 1 });

  /** Devuelve null si está vacío y NaN si no es un número válido. */
  function leer(texto) {
    const t = String(texto ?? "").replace(/[$\s]/g, "");
    if (t === "") return null;
    if (CON_MILES.test(t)) return Number(t.replace(/[.,]/g, ""));
    if (MILES_Y_COMA.test(t)) return Number(t.replace(/\./g, "").replace(",", "."));
    if (MILES_Y_PUNTO.test(t)) return Number(t.replace(/,/g, ""));
    return SIMPLE.test(t) ? Number(t.replace(",", ".")) : NaN;
  }

  function redondear(numero) {
    return Math.round((numero + Number.EPSILON) * 100) / 100;
  }

  function mostrar(numero) {
    return formato.format(numero);
  }

  /** 2.475.900 → 2,5 M. Para espacios angostos. */
  function abreviar(numero) {
    return numero < 10000 ? mostrar(numero) : corto.format(numero);
  }

  App.numeros = { leer, redondear, mostrar, abreviar };
})(globalThis.App = globalThis.App || {});
