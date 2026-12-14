/* Avisos entre módulos: uno emite y los demás escuchan, sin conocerse. */
(function (App) {
  "use strict";

  App.crearEmisor = function () {
    const oyentes = new Set();
    return {
      escuchar(funcion) { oyentes.add(funcion); },
      emitir(...datos) { oyentes.forEach((funcion) => funcion(...datos)); }
    };
  };
})(globalThis.App = globalThis.App || {});
