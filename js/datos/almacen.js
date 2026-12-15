/*
 * Guardado en este navegador, por duplicado:
 *   1. localStorage: inmediato.
 *   2. respaldo.js: escrito en el disco al instante, sobrevive a un apagón.
 *
 * Cada dato va en su propia clave, dentro de un sobre { s: sello, v: valor }. El sello siempre crece:
 * al abrir se comparan las dos copias y gana la más nueva. Lo borrado deja { s: sello, x: 1 }
 * para que la otra copia no lo reviva.
 */
(function (App) {
  "use strict";

  const PREFIJO = "inventario-rapido/v2/";
  const ANTERIOR = "inventario-rapido/"; // así guardaba la primera versión
  const PRODUCTO = "producto/";
  let ultimoSello = 0;

  function disponible() {
    try {
      localStorage.setItem(PREFIJO + "prueba", "1");
      localStorage.removeItem(PREFIJO + "prueba");
      return true;
    } catch (error) {
      return false;
    }
  }

  /* ---------- Sobres ---------- */

  /** Nunca retrocede, aunque el reloj del equipo se atrase. */
  function sellar() {
    ultimoSello = Math.max(Date.now(), ultimoSello + 1);
    return ultimoSello;
  }

  /** Devuelve null si no hay nada o no se puede leer. */
  function abrirSobre(texto) {
    try {
      const sobre = JSON.parse(texto);
      return sobre && typeof sobre.s === "number" ? sobre : null;
    } catch (error) {
      return null;
    }
  }

  function sobreDe(clave) {
    return abrirSobre(localStorage.getItem(PREFIJO + clave));
  }

  function guardarSobre(clave, sobre, calma) {
    const texto = JSON.stringify(sobre);
    localStorage.setItem(PREFIJO + clave, texto); // si no hay espacio, falla aquí
    App.respaldo.anotar(clave, texto, calma);
  }

  /* ---------- Uso diario ---------- */

  function leer(clave, porDefecto) {
    const sobre = sobreDe(clave);
    return sobre && !sobre.x ? sobre.v : porDefecto;
  }

  /** Lanza un error si el navegador no tiene espacio. */
  function escribir(clave, valor, { calma = false } = {}) {
    guardarSobre(clave, { s: sellar(), v: valor }, calma);
  }

  function quitar(clave) {
    const sobre = sobreDe(clave);
    if (sobre && !sobre.x) guardarSobre(clave, { s: sellar(), x: 1 });
  }

  function claves() {
    return Object.keys(localStorage).filter((clave) => clave.startsWith(PREFIJO)).map((clave) => clave.slice(PREFIJO.length));
  }

  /** Los valores de todas las claves que empiezan así. */
  function listar(prefijo) {
    return claves().filter((clave) => clave.startsWith(prefijo)).map((clave) => leer(clave)).filter(Boolean);
  }

  function cargarProductos() { return listar(PRODUCTO); }

  function guardarProducto(producto) { escribir(PRODUCTO + producto.id, producto); }
  function quitarProducto(id) { quitar(PRODUCTO + id); }

  /** Avisa cuando otra pestaña de la aplicación cambia los datos. */
  function alCambiarFuera(funcion) {
    let reloj = 0;
    window.addEventListener("storage", (evento) => {
      if (evento.key !== null && !evento.key.startsWith(PREFIJO)) return;
      if (evento.key === PREFIJO + "borrador") return;
      clearTimeout(reloj);
      reloj = setTimeout(funcion, 50);
    });
  }

  /* ---------- Al abrir ---------- */

  /** Junta las dos copias. Devuelve { recuperados }: filas que un apagón se había llevado de aquí. */
  async function preparar() {
    let recuperados = 0;
    claves().forEach((clave) => recordarSello(sobreDe(clave)));
    try {
      if (await App.respaldo.abrir()) {
        const copia = await App.respaldo.leerTodo();
        copia.forEach((texto) => recordarSello(abrirSobre(texto)));
        recuperados = traerDeLaCopia(copia);
        completarLaCopia(copia);
        await limpiarBorrados(copia);
      }
    } catch (error) {
      console.error("Segundo guardado:", error);
    }
    importarAnterior();
    return { recuperados };
  }

  function recordarSello(sobre) {
    if (sobre) ultimoSello = Math.max(ultimoSello, sobre.s);
  }

  /** Lo que un apagón se llevó de aquí y la copia sí alcanzó a escribir. */
  function traerDeLaCopia(copia) {
    let recuperados = 0;
    copia.forEach((texto, clave) => {
      const enCopia = abrirSobre(texto);
      const aqui = sobreDe(clave);
      if (!enCopia || (aqui && aqui.s >= enCopia.s)) return;
      if (!aqui && enCopia.x) return; // borrado en las dos
      localStorage.setItem(PREFIJO + clave, texto);
      if (clave.startsWith(PRODUCTO) && !enCopia.x) recuperados += 1;
    });
    return recuperados;
  }

  function completarLaCopia(copia) {
    claves().forEach((clave) => {
      const aqui = sobreDe(clave);
      const enCopia = abrirSobre(copia.get(clave));
      if (aqui && (!enCopia || aqui.s > enCopia.s)) App.respaldo.anotar(clave, localStorage.getItem(PREFIJO + clave));
    });
  }

  /** La marca de borrado se quita cuando las dos copias ya la tienen. */
  async function limpiarBorrados(copia) {
    const listos = [...copia.keys()].filter((clave) => {
      const enCopia = abrirSobre(copia.get(clave));
      const aqui = sobreDe(clave);
      return enCopia && enCopia.x && (!aqui || aqui.x);
    });
    await App.respaldo.olvidar(listos);
    listos.forEach((clave) => localStorage.removeItem(PREFIJO + clave));
  }

  /* ---------- Primera versión ---------- */

  /** Pasa lo guardado por la primera versión. Se revisa siempre, por si se abre una copia vieja del proyecto. */
  function importarAnterior() {
    Object.keys(localStorage)
      .filter((completa) => completa.startsWith(ANTERIOR) && !completa.startsWith(PREFIJO))
      .forEach((completa) => {
        try {
          const valor = JSON.parse(localStorage.getItem(completa));
          if (combinarAnterior(completa.slice(ANTERIOR.length), valor)) localStorage.removeItem(completa);
        } catch (error) {
          console.error("No se pudo pasar " + completa, error); // se deja donde está, sin borrarlo
        }
      });
  }

  function combinarAnterior(clave, valor) {
    if (clave.startsWith(PRODUCTO)) {
      if (!valor || PRODUCTO + valor.id !== clave) return false;
      const actual = leer(clave);
      const masNuevo = actual && valor.estado === "pendiente" && valor.actualizado > actual.actualizado;
      if (!sobreDe(clave) || masNuevo) escribir(clave, valor);
      return true;
    }
    if (clave === "siguiente") escribir(clave, Math.max(Number(valor) || 0, leer(clave, 0)));
    else if (clave === "porBorrar") escribir(clave, [...new Set([...leer(clave, []), ...(Array.isArray(valor) ? valor : [])])]);
    else if (["url", "hoja", "enlace", "borrador"].includes(clave)) { if (!sobreDe(clave)) escribir(clave, valor); }
    else return false;
    return true;
  }

  App.almacen = { disponible, preparar, leer, escribir, quitar, listar, cargarProductos, guardarProducto, quitarProducto, alCambiarFuera };
})(globalThis.App = globalThis.App || {});
