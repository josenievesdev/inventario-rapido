/*
 * ¿Se maneja con el dedo? Celular y tablet: se cuenta con la hoja de conteo y su teclado de números,
 * y nada abre solo el teclado del sistema. En el computador (mouse y teclado) todo sigue como siempre.
 * Marca <html data-tactil> para que las hojas de estilo lo sepan.
 */
(function (App) {
  "use strict";

  const emisor = App.crearEmisor();
  const consulta = globalThis.matchMedia ? matchMedia("(pointer: coarse)") : null;

  function activo() { return Boolean(consulta && consulta.matches); }

  function montar() {
    pintar();
    if (consulta) consulta.addEventListener("change", () => { pintar(); emisor.emitir(); });
  }

  function pintar() { document.documentElement.toggleAttribute("data-tactil", activo()); }

  App.tactil = { montar, activo, alCambiar: emisor.escuchar };
})(globalThis.App = globalThis.App || {});
