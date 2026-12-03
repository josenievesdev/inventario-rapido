/* Limpieza y comparación de textos. */
(function (App) {
  "use strict";

  /** Quita espacios sobrantes, saltos de línea y tabulaciones. */
  function limpiar(texto) {
    return String(texto ?? "").replace(/\s+/g, " ").trim();
  }

  /** Para comparar y buscar sin importar tildes ni mayúsculas. */
  function comparable(texto) {
    return limpiar(texto).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  }

  App.textos = { limpiar, comparable };
})(globalThis.App = globalThis.App || {});
