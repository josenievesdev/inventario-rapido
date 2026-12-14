/*
 * Celular y tableta parada: la barra de abajo (Conteo · Siigo · Más) y el menú «Más», que reúne lo del panel
 * de la izquierda del computador: las cifras, la hoja de Google, las descargas y la conexión.
 * Los botones de «Más» pulsan los mismos del panel: hacen exactamente lo mismo.
 */
(function (App) {
  "use strict";

  const { buscar } = App.dom;
  let barra, menu;

  function montar() {
    barra = buscar("#barra-abajo");
    menu = buscar("#dialogo-mas");
    barra.addEventListener("click", (evento) => {
      const boton = evento.target.closest("[data-ir]");
      if (boton) App.vistas.ir(boton.dataset.ir);
    });
    buscar("#abrir-mas").addEventListener("click", abrirMas);
    menu.addEventListener("click", (evento) => {
      const accion = evento.target.closest("[data-hace], a[href]");
      if (!accion) return;
      menu.close();
      if (accion.dataset.hace) document.getElementById(accion.dataset.hace).click();
    });
    App.vistas.alCambiar(pintar);
    pintar();
  }

  function pintar() {
    const actual = App.vistas.actual();
    barra.querySelectorAll("[data-ir]").forEach((boton) => {
      if (boton.dataset.ir === actual) boton.setAttribute("aria-current", "page");
      else boton.removeAttribute("aria-current");
    });
  }

  function abrirMas() {
    const hoja = buscar("#nombre-hoja").textContent;
    buscar("#mas-hoja").textContent = hoja ? "Hoja de Google: " + hoja : "Sin conexión con Google Sheets";
    copiarCifra("#res-unidades", "#mas-unidades");
    copiarCifra("#res-valor", "#mas-valor");
    const enlace = buscar("#ver-hoja");
    const ver = buscar("#mas-ver-hoja");
    ver.hidden = enlace.hidden;
    if (!enlace.hidden) ver.href = enlace.href;
    menu.showModal();
    buscar("#mas-titulo").focus(); // no en un botón: así no se marca ninguno
  }

  /** La cifra completa del panel (el panel guarda en title la cifra sin abreviar). */
  function copiarCifra(desde, hacia) {
    const origen = buscar(desde);
    const destino = buscar(hacia);
    destino.textContent = origen.title || origen.textContent;
    if (origen.dataset.incompleto) destino.dataset.incompleto = origen.dataset.incompleto;
    else delete destino.dataset.incompleto;
  }

  App.navegacion = { montar };
})(globalThis.App = globalThis.App || {});
