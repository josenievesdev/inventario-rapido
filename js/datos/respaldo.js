/*
 * Segundo guardado, a prueba de apagones.
 * El navegador escribe localStorage por tandas: un corte de luz puede llevarse hasta el último minuto.
 * Aquí cada cambio se escribe en el disco apenas ocurre (IndexedDB con durabilidad estricta),
 * en segundo plano y sin frenar lo que se está escribiendo.
 */
(function (App) {
  "use strict";

  const BASE = "inventario-rapido";
  const TIENDA = "datos";
  const emisor = App.crearEmisor();
  const cola = new Map(); // clave → texto que falta por escribir
  let bd = null;
  let escribiendo = false;
  let fallo = "";
  let relojCalma = 0;

  /** Devuelve true si el segundo guardado quedó disponible. */
  function abrir() {
    return new Promise((resolver) => {
      const limite = setTimeout(() => terminar(null, "el navegador tardó en responder"), App.ajustes.esperaRespaldo);
      function terminar(base, motivo) {
        clearTimeout(limite);
        bd = base;
        fallo = motivo;
        resolver(Boolean(base));
      }
      try {
        const peticion = indexedDB.open(BASE, 1);
        peticion.onupgradeneeded = () => peticion.result.createObjectStore(TIENDA);
        peticion.onerror = () => terminar(null, motivoDe(peticion.error));
        peticion.onsuccess = () => {
          const base = peticion.result;
          if (fallo) { base.close(); return; } // respondió después del límite
          base.onclose = () => { bd = null; avisar("el navegador lo cerró"); };
          base.onversionchange = () => base.close();
          terminar(base, "");
        };
      } catch (error) {
        terminar(null, motivoDe(error));
      }
    });
  }

  function motivoDe(error) {
    return (error && error.message) || "el navegador no lo permite";
  }

  /** Todo lo guardado: Map de clave → texto. */
  function leerTodo() {
    return new Promise((resolver, rechazar) => {
      const operacion = bd.transaction(TIENDA, "readonly");
      const claves = operacion.objectStore(TIENDA).getAllKeys();
      const valores = operacion.objectStore(TIENDA).getAll();
      operacion.oncomplete = () => resolver(new Map(claves.result.map((clave, i) => [clave, valores.result[i]])));
      operacion.onabort = () => rechazar(operacion.error);
    });
  }

  /** Apunta un cambio. Con calma: puede esperar un instante (lo que está a medio escribir). */
  function anotar(clave, texto, calma) {
    cola.set(clave, texto);
    if (!bd) return;
    if (!calma) {
      queueMicrotask(vaciarCola); // reúne en una sola escritura lo que ocurre junto
    } else if (!relojCalma) {
      relojCalma = setTimeout(vaciarCola, App.ajustes.esperaBorrador);
    }
  }

  function vaciarCola() {
    if (!bd || escribiendo || !cola.size) return;
    clearTimeout(relojCalma);
    relojCalma = 0;
    escribiendo = true;
    const lote = [...cola];
    cola.clear();
    try {
      const operacion = bd.transaction(TIENDA, "readwrite", { durability: "strict" });
      const tienda = operacion.objectStore(TIENDA);
      lote.forEach(([clave, texto]) => tienda.put(texto, clave));
      operacion.oncomplete = () => {
        escribiendo = false;
        avisar("");
        vaciarCola();
      };
      operacion.onabort = () => devolver(lote, operacion.error);
      if (operacion.commit) operacion.commit();
    } catch (error) {
      devolver(lote, error);
    }
  }

  /** Si no se pudo escribir, se conserva (sin pisar algo más nuevo) y se reintenta. */
  function devolver(lote, error) {
    console.error("Segundo guardado:", error);
    escribiendo = false;
    lote.forEach(([clave, texto]) => { if (!cola.has(clave)) cola.set(clave, texto); });
    avisar(motivoDe(error));
    setTimeout(vaciarCola, 5000);
  }

  /** Quita del todo claves que ya no hacen falta. */
  function olvidar(claves) {
    if (!claves.length) return Promise.resolve();
    return new Promise((resolver, rechazar) => {
      const operacion = bd.transaction(TIENDA, "readwrite", { durability: "strict" });
      claves.forEach((clave) => operacion.objectStore(TIENDA).delete(clave));
      operacion.oncomplete = () => resolver();
      operacion.onabort = () => rechazar(operacion.error);
    });
  }

  function avisar(motivo) {
    if (motivo === fallo) return;
    fallo = motivo;
    emisor.emitir();
  }

  if (globalThis.window) {
    window.addEventListener("pagehide", vaciarCola);
    document.addEventListener("visibilitychange", () => { if (document.hidden) vaciarCola(); });
  }

  App.respaldo = { abrir, leerTodo, anotar, olvidar, fallo: () => fallo, alCambiar: emisor.escuchar };
})(globalThis.App = globalThis.App || {});
