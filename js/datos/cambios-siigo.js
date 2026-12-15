/*
 * Las correcciones a productos de Siigo guardadas en este equipo: una por producto, con el mismo guardado doble del conteo
 * (localStorage y la copia en disco, que sobrevive a un apagón). A Siigo solo llegan cuando la persona sube la plantilla llena.
 * Quedan en este equipo: la plantilla se llena desde el mismo equipo donde se corrigió.
 */
(function (App) {
  "use strict";

  const PREFIJO = "correccion/";
  const emisor = App.crearEmisor();
  let guardadas = null; // Map(código → corrección): se lee una vez

  function cargar() {
    if (!guardadas) guardadas = new Map(App.almacen.listar(PREFIJO).filter((g) => g && g.codigo).map((g) => [g.codigo, g]));
    return guardadas;
  }

  const claveDe = (codigo) => PREFIJO + encodeURIComponent(codigo);

  function todas() { return [...cargar().values()]; }
  function de(codigo) { return cargar().get(codigo) || null; }

  /** Guarda una o varias (las de un mismo producto se reemplazan). Lanza un error si el navegador no tiene espacio. */
  function guardar(lista) {
    const varias = [].concat(lista);
    varias.forEach((guardada) => {
      App.almacen.escribir(claveDe(guardada.codigo), guardada, { calma: varias.length > 1 });
      cargar().set(guardada.codigo, guardada);
    });
    if (varias.length) emisor.emitir();
  }

  function quitar(codigos) {
    const lista = [].concat(codigos).filter((codigo) => cargar().has(codigo));
    lista.forEach((codigo) => {
      App.almacen.quitar(claveDe(codigo));
      cargar().delete(codigo);
    });
    if (lista.length) emisor.emitir();
  }

  App.cambiosSiigo = { todas, de, guardar, quitar, alCambiar: emisor.escuchar };
})(globalThis.App = globalThis.App || {});
