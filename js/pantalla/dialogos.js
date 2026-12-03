/* Ventanas: borrar, conexión y atajos. */
(function (App) {
  "use strict";

  const { buscar } = App.dom;
  let borrar, conexion, campo, error, boton;
  let responder = null;

  function montar() {
    montarBorrado();
    montarConexion();
    buscar("#atajos").addEventListener("click", abrirAtajos);
    document.querySelectorAll("[data-cerrar]").forEach((boton) => {
      const ventana = boton.closest("dialog");
      boton.addEventListener("click", () => cerrar(ventana));
      ventana.addEventListener("cancel", (evento) => { evento.preventDefault(); cerrar(ventana); });
      ventana.addEventListener("click", (evento) => { if (evento.target === ventana && fuera(ventana, evento)) cerrar(ventana); });
    });
  }

  /** El cursor vuelve enseguida: quien escribe rápido no espera al aviso de cierre del navegador. */
  function cerrar(ventana) {
    if (ventana.open) ventana.close();
    App.captura.enfocar();
  }

  /** Clic en el fondo oscuro. */
  function fuera(ventana, { clientX, clientY }) {
    const sitio = ventana.getBoundingClientRect();
    return clientX < sitio.left || clientX > sitio.right || clientY < sitio.top || clientY > sitio.bottom;
  }

  function abrirAtajos() {
    buscar("#dialogo-atajos").showModal();
    buscar("#atajos-titulo").focus();
  }

  /* ---------- Borrar ---------- */

  function montarBorrado() {
    borrar = buscar("#dialogo-borrar");
    borrar.addEventListener("click", (evento) => {
      const opcion = evento.target.closest("[data-respuesta]");
      if (opcion) cerrarBorrado(opcion.dataset.respuesta === "si");
    });
    borrar.addEventListener("cancel", () => cerrarBorrado(false));
    // "close" llega un instante después: si ya se abrió otra confirmación, no es para ella.
    borrar.addEventListener("close", () => { if (!borrar.open) cerrarBorrado(false); });
  }

  function cerrarBorrado(acepta) {
    const entregar = responder;
    responder = null;
    if (borrar.open) borrar.close();
    if (entregar) entregar(acepta);
  }

  function confirmarBorrado(producto) {
    buscar("#borrar-texto").textContent = producto.codigo + " · " + producto.nombre;
    borrar.showModal();
    buscar('[data-respuesta="si"]', borrar).focus();
    return new Promise((resolver) => { responder = resolver; });
  }

  /* ---------- Conexión ---------- */

  function montarConexion() {
    conexion = buscar("#dialogo-conexion");
    campo = buscar("#url");
    error = buscar("#url-error");
    boton = buscar("#conectar");
    buscar("#conexion").addEventListener("click", abrirConexion);
    buscar("#formulario-conexion").addEventListener("submit", conectar);
    buscar("#desconectar").addEventListener("click", desconectar);
  }

  function abrirConexion() {
    const google = App.sincronizador.estado();
    const actual = buscar("#conexion-actual");
    actual.hidden = !google.conectado;
    actual.textContent = google.hoja + " · Inventario";
    buscar("#desconectar").hidden = !google.conectado;
    buscar("#ayuda-url").open = !google.conectado;
    boton.textContent = google.conectado ? "Guardar" : "Conectar";
    campo.value = google.url;
    error.textContent = "";
    conexion.showModal();
    campo.focus();
    campo.select();
  }

  async function conectar(evento) {
    evento.preventDefault();
    if (boton.disabled) return;
    const url = campo.value.trim();
    error.textContent = App.google.revisarUrl(url);
    if (error.textContent) { campo.focus(); return; }
    const rotulo = boton.textContent;
    boton.disabled = true;
    boton.textContent = "Conectando";
    try {
      const hoja = await App.sincronizador.conectar(url);
      cerrar(conexion);
      App.mensajes.bien("Conectado a " + hoja, 4000);
    } catch (fallo) {
      error.textContent = fallo.message;
    } finally {
      boton.disabled = false;
      boton.textContent = rotulo;
    }
  }

  function desconectar() {
    App.sincronizador.desconectar();
    cerrar(conexion);
    App.mensajes.nota("Desconectado. Tus productos siguen aquí");
  }

  App.dialogos = { montar, confirmarBorrado, abrirConexion, abrirAtajos };
})(globalThis.App = globalThis.App || {});
