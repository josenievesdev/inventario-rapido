/* Cifras del panel, estado de Google Sheets y avisos que piden una decisión. */
(function (App) {
  "use strict";

  const { buscar, crear } = App.dom;
  const { mostrar } = App.numeros;

  function montar() {
    buscar("#boton-google").addEventListener("click", sincronizarAhora);
  }

  function sincronizarAhora() {
    if (App.sincronizador.estado().conectado) App.sincronizador.sincronizar({ manual: true });
    else App.dialogos.abrirConexion();
  }

  function pintar() {
    pintarResumen();
    pintarGoogle();
    pintarAvisos();
  }

  /* ---------- Cifras ---------- */

  function pintarResumen() {
    const resumen = App.consultas.resumir(App.inventario.todos());
    cifra("#res-unidades", "", resumen.unidades);
    cifra("#res-valor", "$", resumen.valor);
    const valor = buscar("#res-valor");
    if (resumen.sinPrecio) valor.dataset.incompleto = mostrar(resumen.sinPrecio) + " sin precio";
    else delete valor.dataset.incompleto;
    App.filtros.pintarCantidades({ todos: resumen.productos, conStock: resumen.conStock, sinStock: resumen.sinStock });
  }

  /** La cifra completa, y una corta para cuando el panel está angosto. */
  function cifra(selector, signo, numero) {
    const nodo = buscar(selector);
    const largo = signo + mostrar(numero);
    if (nodo.title === largo) return;
    nodo.title = largo;
    nodo.replaceChildren(
      crear("span", { clase: "largo", texto: largo }),
      crear("span", { clase: "corto", "aria-hidden": "true", texto: signo + App.numeros.abreviar(numero) })
    );
  }

  /* ---------- Google Sheets ---------- */

  function pintarGoogle() {
    const google = App.sincronizador.estado();
    const [texto, tipo] = describir(google, App.inventario.contar());
    const boton = buscar("#boton-google");
    boton.dataset.tipo = tipo;
    boton.title = google.conectado ? "Sincronizar (Ctrl+S)" : "";
    buscar("#texto-google").textContent = texto;
    buscar("#nombre-hoja").textContent = google.hoja;
    const enlace = buscar("#ver-hoja"); // abre justo la pestaña donde están los productos
    enlace.hidden = !google.enlace;
    if (google.enlace) enlace.href = google.enlace;
  }

  function describir(google, cuenta) {
    const faltan = cuenta.porSubir ? " · " + mostrar(cuenta.porSubir) : "";
    if (!google.conectado) return ["Conectar", "neutro"];
    if (!navigator.onLine) return ["Sin internet" + faltan, "ojo"];
    if (google.fase === "subiendo") return ["Subiendo", "activo"];
    if (google.fase === "leyendo") return ["Actualizando", "activo"];
    if (google.error) return ["Reintentando" + faltan, "mal"];
    if (cuenta.errores) return [mostrar(cuenta.errores) + " con error", "mal"];
    if (cuenta.porSubir) return [mostrar(cuenta.porSubir) + " por subir", "ojo"];
    if (cuenta.ausentes || google.problemas.length || google.vaciadas.length) return ["Revisar", "ojo"];
    return ["Al día", "bien"];
  }

  /* ---------- Avisos ---------- */

  function pintarAvisos() {
    const google = App.sincronizador.estado();

    if (App.respaldo.fallo()) App.mensajes.fijar("respaldo", "La segunda copia local no está activa", "ojo");
    else App.mensajes.soltar("respaldo");

    if (google.conectado && google.error && navigator.onLine) {
      App.mensajes.fijar("error", google.error, "mal", [{ texto: "Revisar", alPulsar: App.dialogos.abrirConexion }]);
    } else App.mensajes.soltar("error");

    pintarAusentes(google.conectado);
    pintarVaciadas(google.conectado ? google.vaciadas : []);
    pintarProblemas(google.conectado ? google.problemas : []);

    const avisos = App.sincronizador.recogerAvisos();
    if (avisos.length) App.mensajes.nota(avisos.join(" · "), 12000);
  }

  function pintarAusentes(conectado) {
    const ausentes = conectado ? App.inventario.todos().filter((producto) => producto.estado === "ausente") : [];
    if (!ausentes.length) { App.mensajes.soltar("ausentes"); return; }
    const [primero] = ausentes;
    const texto = ausentes.length === 1 ? "Ya no está en la hoja: " + primero.codigo + " · " + primero.nombre : mostrar(ausentes.length) + " productos ya no están en la hoja";
    App.mensajes.fijar("ausentes", texto, "ojo", [
      { texto: "Volver a subir", alPulsar: () => App.inventario.resolverAusentes("subir") },
      { texto: "Quitar", alPulsar: () => App.inventario.resolverAusentes("quitar") }
    ]);
  }

  function pintarVaciadas(vaciadas) {
    if (!vaciadas.length) { App.mensajes.soltar("vaciadas"); return; }
    const lista = vaciadas.map(({ titulo, ids }) => titulo + " (" + mostrar(ids.length) + ")").join(", ");
    const decidir = (decision) => () => {
      App.inventario.resolverVaciadas(decision, vaciadas);
      App.sincronizador.resuelto("vaciadas");
    };
    App.mensajes.fijar("vaciadas", "Datos borrados en la hoja: " + lista, "ojo", [
      { texto: "Restaurar", alPulsar: decidir("subir") },
      { texto: "Aceptar", alPulsar: decidir("vaciar") }
    ]);
  }

  function pintarProblemas(problemas) {
    if (!problemas.length) { App.mensajes.soltar("problemas"); return; }
    const [primero] = problemas;
    const texto = "Fila " + primero.fila + " de la hoja: " + primero.motivo + (problemas.length > 1 ? " (y " + mostrar(problemas.length - 1) + " más)" : "");
    const conocidos = problemas.map(({ id }) => id).filter((id) => App.inventario.obtener(id));
    const restaurar = () => {
      App.inventario.reenviar(conocidos);
      App.sincronizador.resuelto("problemas");
    };
    App.mensajes.fijar("problemas", texto, "ojo", conocidos.length ? [{ texto: "Restaurar", alPulsar: restaurar }] : []);
  }

  App.encabezado = { montar, pintar, sincronizarAhora };
})(globalThis.App = globalThis.App || {});
