/* Atajos para crear y buscar elementos. El texto siempre entra como texto, nunca como HTML. */
(function (App) {
  "use strict";

  function buscar(selector, desde = document) {
    return desde.querySelector(selector);
  }

  function crear(etiqueta, atributos = {}, ...hijos) {
    const nodo = document.createElement(etiqueta);
    Object.entries(atributos).forEach(([clave, valor]) => {
      if (valor === null || valor === undefined || valor === false) return;
      if (clave === "clase") nodo.className = valor;
      else if (clave === "texto") nodo.textContent = valor;
      else nodo.setAttribute(clave, valor === true ? "" : valor);
    });
    nodo.append(...hijos);
    return nodo;
  }

  /** Un icono de los definidos al inicio de index.html. */
  function icono(nombre) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const uso = document.createElementNS("http://www.w3.org/2000/svg", "use");
    svg.setAttribute("aria-hidden", "true");
    uso.setAttribute("href", "#i-" + nombre);
    svg.append(uso);
    return svg;
  }

  /** ¿El clic o el toque cayó fuera del elemento? En una ventana abierta, eso es el fondo oscuro. */
  function fuera(elemento, { clientX, clientY }) {
    const sitio = elemento.getBoundingClientRect();
    return clientX < sitio.left || clientX > sitio.right || clientY < sitio.top || clientY > sitio.bottom;
  }

  App.dom = { buscar, crear, icono, fuera };
})(globalThis.App = globalThis.App || {});
