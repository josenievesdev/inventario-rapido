/*
 * El catálogo de Siigo, sin pantalla ni internet: armarlo con lo que entrega la hoja y buscar en él.
 * En el negocio se busca por nombre o por el código que trae la caja (en Siigo, la «referencia»).
 */
(function (App) {
  "use strict";

  const CAMPOS = ["codigo", "nombre", "referencia", "barras", "grupo", "tipo", "unidad", "activo", "controla", "disponible",
    "conIva", "impuestos", "marca", "modelo", "creado", "modificado", "id"];
  const indices = new WeakMap(); // un producto del catálogo nunca cambia: su índice se calcula una vez

  /**
   * De { columnas, filas }, como llega de la hoja, a { fecha, enlace, bodegas, listas, productos }.
   * Cada producto trae sus cantidades por bodega y sus precios en el mismo orden que bodegas y listas.
   */
  function armar(datos) {
    const columnas = (datos && datos.columnas) || [];
    const bodegas = [];
    const listas = [];
    const lectores = columnas.map((columna, j) => {
      const clave = String(columna.clave || "");
      if (clave.startsWith("bodega:")) {
        const k = bodegas.push({ clave, nombre: columna.nombre || columna.titulo }) - 1;
        return (producto, fila) => { producto.bodegas[k] = numero(fila[j]); };
      }
      if (clave.startsWith("precio:")) {
        const k = listas.push({ clave, nombre: columna.titulo }) - 1;
        return (producto, fila) => { producto.precios[k] = numero(fila[j]); };
      }
      if (clave === "disponible") return (producto, fila) => { producto.disponible = numero(fila[j]); };
      if (CAMPOS.includes(clave)) return (producto, fila) => { producto[clave] = texto(fila[j]); };
      return () => {}; // una columna que esta versión no conoce
    });
    const productos = ((datos && datos.filas) || []).map((fila) => {
      const producto = Object.fromEntries(CAMPOS.map((campo) => [campo, ""]));
      Object.assign(producto, { disponible: null, bodegas: bodegas.map(() => null), precios: listas.map(() => null) });
      lectores.forEach((leer) => leer(producto, fila));
      return producto;
    });
    return { fecha: (datos && datos.fecha) || "", enlace: (datos && datos.enlace) || "", bodegas, listas, productos };
  }

  function numero(valor) { return typeof valor === "number" && Number.isFinite(valor) ? valor : null; }
  function texto(valor) { return valor === null || valor === undefined ? "" : String(valor); }

  /* ---------- Buscar ---------- */

  /** "ETI-138", "eti 138" y "ETI138" son el mismo código. */
  function clave(texto) {
    return App.textos.comparable(texto).replace(/[^a-z0-9]/g, "");
  }

  function indice(producto) {
    let datos = indices.get(producto);
    if (!datos) {
      const { comparable } = App.textos;
      const nombre = comparable(producto.nombre);
      datos = {
        claves: [producto.codigo, producto.referencia, producto.barras].map(clave).filter(Boolean),
        palabras: nombre.split(" "),
        todo: comparable([producto.nombre, producto.codigo, producto.referencia, producto.barras, producto.marca, producto.modelo, producto.grupo].join(" ")),
        nombre,
        activo: producto.activo !== "No",
        conExistencias: producto.disponible > 0
      };
      indices.set(producto, datos);
    }
    return datos;
  }

  /**
   * Qué tan bien coincide, de 0 (lo mejor) a 5; -1 si no coincide.
   * 0 el código, la referencia o el código de barras exactos · 1 uno de ellos empieza así
   * 2 el nombre empieza así · 3 cada palabra empieza una palabra del nombre
   * 4 cada palabra aparece en algún dato · 5 un código la contiene
   */
  function nivel(datos, buscado, palabras) {
    if (buscado && datos.claves.includes(buscado)) return 0;
    if (buscado.length >= 2 && datos.claves.some((c) => c.startsWith(buscado))) return 1;
    if (palabras.every((palabra) => datos.todo.includes(palabra))) {
      if (datos.nombre.startsWith(palabras.join(" "))) return 2;
      if (palabras.every((palabra) => datos.palabras.some((p) => p.startsWith(palabra)))) return 3;
      return 4;
    }
    return buscado.length >= 3 && datos.claves.some((c) => c.includes(buscado)) ? 5 : -1;
  }

  /**
   * Sin texto: todo el catálogo, en el orden de la hoja (por código).
   * Con texto: lo que mejor coincide primero; a igual coincidencia, activos y con existencias primero, y luego por nombre.
   */
  function buscar(catalogo, texto, limite = Infinity) {
    if (!catalogo) return { total: 0, productos: [] };
    const palabras = App.textos.comparable(texto).split(" ").filter(Boolean);
    if (!palabras.length) return { total: catalogo.productos.length, productos: catalogo.productos.slice(0, limite) };
    const buscado = clave(texto);
    const encontrados = [];
    catalogo.productos.forEach((producto) => {
      const datos = indice(producto);
      const n = nivel(datos, buscado, palabras);
      if (n >= 0) encontrados.push({ producto, datos, n });
    });
    encontrados.sort((a, b) => a.n - b.n || b.datos.activo - a.datos.activo || b.datos.conExistencias - a.datos.conExistencias ||
      comparar(a.datos.nombre, b.datos.nombre) || comparar(a.producto.codigo, b.producto.codigo));
    return { total: encontrados.length, productos: encontrados.slice(0, limite).map(({ producto }) => producto) };
  }

  function comparar(a, b) { return a < b ? -1 : a > b ? 1 : 0; }

  /* ---------- Conteo contra Siigo ---------- */

  const porCodigos = new WeakMap();

  /** El producto de Siigo con ese código, o undefined. */
  function porCodigo(catalogo, codigo) {
    if (!catalogo || !codigo) return undefined;
    let mapa = porCodigos.get(catalogo);
    if (!mapa) {
      mapa = new Map(catalogo.productos.map((producto) => [producto.codigo, producto]));
      porCodigos.set(catalogo, mapa);
    }
    return mapa.get(String(codigo).trim());
  }

  /**
   * Lo contado frente a lo que dice Siigo.
   * tipo: "sin" (no está unido a Siigo), "falta" (ese código no está en la copia), "sin-conteo", "igual" o "distinto".
   * diferencia: contado menos Siigo; null si falta alguno de los dos.
   */
  function frenteASiigo(catalogo, codigo, contado) {
    if (!codigo) return { tipo: "sin", siigo: null, diferencia: null };
    const producto = porCodigo(catalogo, codigo);
    if (!producto) return { tipo: "falta", siigo: null, diferencia: null };
    const siigo = producto.disponible;
    const diferencia = siigo === null || contado === null || contado === undefined ? null : App.numeros.redondear(contado - siigo);
    return { tipo: diferencia === null ? "sin-conteo" : diferencia === 0 ? "igual" : "distinto", siigo, diferencia, producto };
  }

  /**
   * La comparación en pocas palabras, para la columna «Diferencia»: { texto, tipo }.
   * tipo da el color: bien (cuadra), faltan, sobran, ojo (el código no está en Siigo) o nada.
   */
  function describirDiferencia(frente) {
    if (frente.tipo === "sin") return { texto: "Sin código Siigo", tipo: "nada" };
    if (frente.tipo === "falta") return { texto: "No está en Siigo", tipo: "ojo" };
    if (frente.siigo === null) return { texto: "Siigo no tiene el dato", tipo: "nada" };
    if (frente.diferencia === null) return { texto: "Falta lo contado", tipo: "nada" };
    if (frente.diferencia === 0) return { texto: "Cuadra", tipo: "bien" };
    const cuanto = App.numeros.mostrar(Math.abs(frente.diferencia));
    return frente.diferencia > 0 ? { texto: "Sobran " + cuanto, tipo: "sobran" } : { texto: "Faltan " + cuanto, tipo: "faltan" };
  }

  App.catalogo = { armar, buscar, clave, porCodigo, frenteASiigo, describirDiferencia };
})(globalThis.App = globalThis.App || {});
