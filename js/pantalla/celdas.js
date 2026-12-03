/* Las casillas: las mismas para la fila nueva y para las filas guardadas. */
(function (App) {
  "use strict";

  const { crear } = App.dom;

  function nueva(columna, etiqueta, atributos = {}) {
    const esTexto = columna.tipo === "texto";
    return crear("input", {
      clase: esTexto ? "celda" : "celda numero",
      type: "text",
      "data-clave": columna.clave,
      "aria-label": etiqueta,
      autocomplete: "off",
      spellcheck: "false",
      enterkeyhint: "next",
      inputmode: esTexto ? null : columna.tipo === "entero" ? "numeric" : "decimal",
      maxlength: esTexto ? columna.maximo : 20,
      ...atributos
    });
  }

  function columnaDe(celda) {
    return App.columnas.find((columna) => columna.clave === celda.dataset.clave);
  }

  function deFila(fila) {
    return [...fila.querySelectorAll(".celda")];
  }

  function enFila(fila, clave) {
    return fila.querySelector('.celda[data-clave="' + clave + '"]');
  }

  /** Lleva el cursor a la casilla con el texto seleccionado: escribir lo reemplaza. */
  function enfocar(celda) {
    celda.focus({ preventScroll: true });
    celda.select();
    celda.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  function marcar(celda, error) {
    celda.classList.toggle("con-error", Boolean(error));
    if (error) celda.setAttribute("aria-invalid", "true");
    else celda.removeAttribute("aria-invalid");
    celda.title = error || "";
  }

  /** En las casillas de número no entran letras. */
  function vigilarNumeros(zona) {
    zona.addEventListener("beforeinput", (evento) => {
      const celda = evento.target;
      if (!celda.classList || !celda.classList.contains("numero") || !evento.data) return;
      if (/^[\d.,$\s]+$/.test(evento.data)) return;
      evento.preventDefault();
      celda.classList.remove("rechazo");
      void celda.offsetWidth; // reinicia la animación
      celda.classList.add("rechazo");
    });
  }

  App.celdas = { nueva, columnaDe, deFila, enFila, enfocar, marcar, vigilarNumeros };
})(globalThis.App = globalThis.App || {});
