/* Los botones laterales filtran los conteos guardados. El buscador de Productos es de sugerencias.js. */
(function (App) {
  "use strict";

  const { buscar } = App.dom;
  const emisor = App.crearEmisor();
  let filtro = "todos";
  let botones;

  function montar() {
    botones = [...document.querySelectorAll("[data-filtro]")];
    botones.forEach((boton) => boton.addEventListener("click", () => elegir(boton.dataset.filtro)));
    App.vistas.alCambiar(pintarBotones); // en la vista de Siigo ningún filtro queda marcado
    pintarBotones();
  }

  function poner(valor) {
    filtro = valor;
    pintarBotones();
    emisor.emitir();
  }

  function elegir(valor) {
    const volvio = App.vistas.cambiar("inventario");
    poner(valor);
    if (volvio || valor === "todos") App.captura.enfocar();
  }

  /** Alt+1, Alt+2 y Alt+3 eligen el filtro en ese orden. */
  function elegirPorNumero(numero) {
    const boton = botones[numero - 1];
    if (boton) elegir(boton.dataset.filtro);
  }

  function limpiar() { if (activo()) poner("todos"); }
  function activo() { return filtro !== "todos"; }
  function aplicar(lista) { return App.consultas.filtrar(lista, { texto: "", filtro }); }

  function pintarBotones() {
    botones.forEach((boton) => boton.setAttribute("aria-pressed", String(!App.vistas.esSiigo() && boton.dataset.filtro === filtro)));
  }

  function pintarCantidades(cantidades) {
    botones.forEach((boton) => { buscar("b", boton).textContent = App.numeros.mostrar(cantidades[boton.dataset.filtro]); });
  }

  App.filtros = { montar, aplicar, activo, limpiar, elegirPorNumero, pintarCantidades, alCambiar: emisor.escuchar };
})(globalThis.App = globalThis.App || {});
