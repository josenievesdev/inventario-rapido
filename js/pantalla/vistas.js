/*
 * Qué muestra la zona principal: el inventario que se cuenta o el catálogo de Siigo (solo consulta).
 * Cada vista tiene su buscador arriba; el panel, las cifras y los avisos de Google son los mismos.
 */
(function (App) {
  "use strict";

  const { buscar } = App.dom;
  const emisor = App.crearEmisor();
  let actual = "inventario";
  let partes = {};

  function montar() {
    partes = {
      inventario: ["#buscador-inventario", "#conteo", "#chips", "#lienzo", "#ficha"].map((selector) => buscar(selector)),
      siigo: ["#buscador-siigo", "#vista-siigo"].map((selector) => buscar(selector))
    };
    pintar();
  }

  /** Devuelve true si cambió. No pone el cursor en la otra vista. */
  function cambiar(vista) {
    if (vista === actual || !partes[vista]) return false;
    // Una casilla a medio corregir se guarda (o se deshace) como al hacer clic en otro lado:
    // si solo se ocultara, el navegador podría quitarle el cursor sin avisar y el cambio quedaría sin guardar.
    const foco = document.activeElement;
    if (foco && partes[actual].some((nodo) => nodo.contains(foco))) foco.blur();
    actual = vista;
    pintar();
    emisor.emitir();
    return true;
  }

  /** Muestra esa vista y deja el cursor donde se trabaja en ella: la fila nueva o el buscador de Siigo. */
  function ir(vista) {
    cambiar(vista);
    App.captura.enfocar();
  }

  function pintar() {
    Object.entries(partes).forEach(([vista, nodos]) => nodos.forEach((nodo) => { nodo.hidden = vista !== actual; }));
  }

  App.vistas = { montar, cambiar, ir, actual: () => actual, esSiigo: () => actual === "siigo", alCambiar: emisor.escuchar };
})(globalThis.App = globalThis.App || {});
