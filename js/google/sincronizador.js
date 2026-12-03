/*
 * Sube los cambios en segundo plano mientras se sigue escribiendo.
 * Nunca hay dos envíos a la vez; si algo falla, reintenta solo.
 */
(function (App) {
  "use strict";

  const emisor = App.crearEmisor();
  const estado = { fase: "libre", error: "", avisos: [], problemas: [], vaciadas: [], enviando: new Set(), hoja: "", enlace: "" };
  let url = "";
  let ocupado = false;
  let otraVez = null;      // petición que llegó mientras se trabajaba
  let faltaLeer = true;    // la hoja se lee al abrir y después de una falla
  let ultimaLectura = 0;
  let fallos = 0;
  let reloj = 0;

  function iniciar() {
    url = App.almacen.leer("url", "");
    estado.hoja = App.almacen.leer("hoja", "");
    estado.enlace = App.google.enlaceSeguro(App.almacen.leer("enlace", ""));
    window.addEventListener("online", () => sincronizar());
    window.addEventListener("offline", emisor.emitir);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) return;
      if (Date.now() - ultimaLectura > App.ajustes.releerDespuesDe * 1000) faltaLeer = true;
      sincronizar();
    });
    sincronizar();
  }

  function cambiarFase(fase) {
    estado.fase = fase;
    emisor.emitir();
  }

  /* ---------- Conexión ---------- */

  async function conectar(nueva) {
    const respuesta = await App.google.enviar(nueva, { accion: "probar" });
    App.almacen.escribir("url", nueva);
    url = nueva;
    recordarHoja(respuesta);
    Object.assign(estado, { error: "", problemas: [], vaciadas: [] });
    fallos = 0;
    faltaLeer = true;
    emisor.emitir();
    sincronizar();
    return respuesta.hoja;
  }

  function desconectar() {
    clearTimeout(reloj);
    reloj = 0;
    url = "";
    ["url", "hoja", "enlace"].forEach(App.almacen.quitar);
    Object.assign(estado, { error: "", problemas: [], vaciadas: [], hoja: "", enlace: "" });
    emisor.emitir();
  }

  /** Para mostrar siempre en qué hoja quedan los productos. */
  function recordarHoja({ hoja, enlace }) {
    const seguro = App.google.enlaceSeguro(enlace);
    if (hoja === estado.hoja && seguro === estado.enlace) return;
    Object.assign(estado, { hoja, enlace: seguro });
    App.almacen.escribir("hoja", hoja);
    App.almacen.escribir("enlace", seguro);
  }

  /* ---------- Ciclo ---------- */

  /** Tras guardar una fila: espera un instante por si vienen más y las sube juntas. */
  function programar() {
    if (!url || (reloj && fallos)) return; // si hubo una falla, ya hay un reintento en camino
    clearTimeout(reloj);
    reloj = setTimeout(() => sincronizar(), App.ajustes.esperaParaSubir);
  }

  function reintentar() {
    const esperas = App.ajustes.reintentos;
    clearTimeout(reloj);
    reloj = setTimeout(() => sincronizar(), esperas[Math.min(fallos, esperas.length) - 1] * 1000);
  }

  async function sincronizar({ manual = false } = {}) {
    if (!url) return;
    if (ocupado) { otraVez = { manual: manual || Boolean(otraVez && otraVez.manual) }; return; }
    clearTimeout(reloj);
    reloj = 0;
    if (!navigator.onLine) { emisor.emitir(); return; }
    if (manual) faltaLeer = true;
    ocupado = true;
    const destino = url;
    try {
      await subir(destino, manual);
      if (faltaLeer && destino === url) await leer(destino);
      fallos = 0;
      estado.error = "";
    } catch (error) {
      if (destino === url) {
        fallos += 1;
        estado.error = error.message;
        reintentar();
      }
    } finally {
      ocupado = false;
      estado.enviando.clear();
      cambiarFase("libre");
      if (otraVez) {
        const siguiente = otraVez;
        otraVez = null;
        sincronizar(siguiente);
      } else if (!fallos && App.inventario.pendientes({ limite: 1, sinContar: new Set() }).length) {
        programar();
      }
    }
  }

  async function subir(destino, manual) {
    const intentados = new Set();
    for (;;) {
      const limite = App.ajustes.productosPorEnvio;
      const enviados = App.inventario.pendientes({ limite, conErrores: manual, sinContar: intentados });
      const borrados = App.inventario.borradosPendientes(limite).filter((id) => !intentados.has("borrar/" + id));
      if (!enviados.length && !borrados.length) return;
      enviados.forEach((producto) => intentados.add(producto.id + "/" + producto.version));
      borrados.forEach((id) => intentados.add("borrar/" + id));
      estado.enviando = new Set(enviados.map((producto) => producto.id));
      cambiarFase("subiendo");
      const respuesta = await App.google.enviar(destino, { accion: "guardar", borrar: borrados, productos: enviados.map(paraEnviar) });
      if (destino !== url) return; // se cambió de hoja mientras respondía
      recordarHoja(respuesta);
      estado.enviando.clear();
      anunciar(App.inventario.aplicarSubida(enviados, borrados, respuesta));
    }
  }

  async function leer(destino) {
    cambiarFase("leyendo");
    const lectura = await App.google.enviar(destino, { accion: "leer" });
    if (destino !== url) return;
    recordarHoja(lectura);
    estado.problemas = lectura.problemas;
    estado.vaciadas = App.inventario.aplicarLectura(lectura);
    faltaLeer = false;
    ultimaLectura = Date.now();
  }

  function paraEnviar(producto) {
    const { id, codigo, registrado, actualizado, cambios } = producto;
    const datos = { id, codigo, registrado, actualizado, cambios };
    App.columnas.forEach(({ clave }) => { datos[clave] = producto[clave]; });
    return datos;
  }

  function anunciar(textos) {
    if (textos.length) estado.avisos.push(...textos);
  }

  /** La persona ya decidió qué hacer con las columnas vacías o las filas con problemas. */
  function resuelto(cual) {
    estado[cual] = [];
    faltaLeer = true; // al terminar de subir se lee la hoja otra vez para confirmar
    emisor.emitir();
    sincronizar();
  }

  /** Entrega los avisos una sola vez. */
  function recogerAvisos() {
    return estado.avisos.splice(0);
  }

  App.sincronizador = {
    iniciar, conectar, desconectar, programar, sincronizar, resuelto, recogerAvisos,
    estado: () => ({ ...estado, conectado: Boolean(url), url }),
    alCambiar: emisor.escuchar
  };
})(globalThis.App = globalThis.App || {});
