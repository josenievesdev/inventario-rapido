/*
 * La copia del catálogo de Siigo en este equipo, solo para consultar: desde aquí nunca se escribe en Siigo.
 * Pesa uno o dos megas: va en IndexedDB, en una base aparte del inventario, para no quitarle espacio.
 * Si el navegador no deja guardarla, se vuelve a pedir a la hoja la próxima vez.
 */
(function (App) {
  "use strict";

  const BASE = "inventario-rapido-siigo";
  const TIENDA = "catalogo";
  const CLAVE = "ultimo";
  const emisor = App.crearEmisor();
  let actual = null;  // { url, catalogo }: de qué hoja vino y el catálogo armado
  let lectura = null; // la lectura del disco al abrir, una sola vez

  function abrirBase() {
    return new Promise((resolver, rechazar) => {
      const peticion = indexedDB.open(BASE, 1);
      peticion.onupgradeneeded = () => peticion.result.createObjectStore(TIENDA);
      peticion.onsuccess = () => resolver(peticion.result);
      peticion.onerror = () => rechazar(peticion.error);
      peticion.onblocked = () => rechazar(new Error("otra pestaña tiene la copia de Siigo abierta"));
    });
  }

  /** Una operación en la base. hacer(tienda) devuelve la petición cuyo resultado interesa. */
  async function operar(modo, hacer) {
    const bd = await abrirBase();
    try {
      return await new Promise((resolver, rechazar) => {
        const operacion = bd.transaction(TIENDA, modo);
        const peticion = hacer(operacion.objectStore(TIENDA));
        operacion.oncomplete = () => resolver(peticion.result);
        operacion.onabort = () => rechazar(operacion.error);
      });
    } finally {
      bd.close();
    }
  }

  /** Lee la copia guardada. Las llamadas siguientes esperan esa misma lectura. */
  function cargar() {
    if (!lectura) {
      lectura = operar("readonly", (tienda) => tienda.get(CLAVE))
        .then((guardada) => { if (guardada && !actual) poner(guardada.url, guardada.datos); })
        .catch((error) => console.error("Copia de Siigo:", error));
    }
    return lectura;
  }

  function poner(url, datos) {
    actual = { url, catalogo: App.catalogo.armar(datos) };
    emisor.emitir();
  }

  /** El catálogo que vino de la hoja de esa URL, o null. */
  function de(url) {
    return actual && url && actual.url === url ? actual.catalogo : null;
  }

  /** Guarda lo que respondió la hoja: un catálogo nuevo, «sin cambios» o que ya no hay catálogo. */
  async function recibir(url, siigo) {
    if (siigo && siigo.sinCambios) return;
    if (!siigo) {
      if (!actual || actual.url !== url) return;
      actual = null;
      emisor.emitir();
      await guardar(null);
      return;
    }
    poner(url, siigo);
    await guardar({ url, datos: siigo });
  }

  async function guardar(valor) {
    try {
      await operar("readwrite", (tienda) => (valor ? tienda.put(valor, CLAVE) : tienda.delete(CLAVE)));
    } catch (error) {
      console.error("No se pudo guardar la copia de Siigo:", error); // se vuelve a pedir la próxima vez
    }
  }

  App.copiaSiigo = { cargar, de, recibir, alCambiar: emisor.escuchar };
})(globalThis.App = globalThis.App || {});
