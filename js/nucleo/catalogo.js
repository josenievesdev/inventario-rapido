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

  /* ---------- Lo que entrega la cámara o el lector de barras ---------- */

  const porClaves = new WeakMap();

  /** Las claves con que lo leído puede estar en Siigo. Un UPC-A (12 cifras) es el mismo EAN-13 con un 0 adelante. */
  function variantes(texto) {
    const base = clave(texto);
    if (/^\d{12}$/.test(base)) return [base, "0" + base];
    if (/^0\d{12}$/.test(base)) return [base, base.slice(1)];
    return base ? [base] : [];
  }

  /** Los productos cuyo código, referencia o código de barras es exactamente lo leído: casi siempre uno; activos primero. */
  function porLectura(catalogo, texto) {
    if (!catalogo) return [];
    let mapa = porClaves.get(catalogo);
    if (!mapa) {
      mapa = new Map();
      catalogo.productos.forEach((producto) => {
        new Set([producto.codigo, producto.referencia, producto.barras].map(clave).filter(Boolean)).forEach((c) => {
          if (!mapa.has(c)) mapa.set(c, []);
          mapa.get(c).push(producto);
        });
      });
      porClaves.set(catalogo, mapa);
    }
    const encontrados = new Set();
    variantes(texto).forEach((c) => (mapa.get(c) || []).forEach((producto) => encontrados.add(producto)));
    return [...encontrados].sort((a, b) => (b.activo !== "No") - (a.activo !== "No"));
  }

  /** Cuántos productos tienen código de barras en Siigo: los demás, la cámara no los encuentra. */
  function conBarras(catalogo) {
    return catalogo ? catalogo.productos.filter((producto) => clave(producto.barras)).length : 0;
  }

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
   * tipo da el color: bien (cuadra), faltan, sobran, fuera (el código no está en Siigo) o nada (no hay con qué comparar).
   */
  function describirDiferencia(frente) {
    if (frente.tipo === "falta") return { texto: "No está en Siigo", tipo: "fuera" };
    if (frente.diferencia === null) return { texto: "—", tipo: "nada" }; // sin código Siigo, Siigo sin el dato o sin contar
    if (frente.diferencia === 0) return { texto: "Cuadra ✓", tipo: "bien" };
    const cuanto = App.numeros.mostrar(Math.abs(frente.diferencia));
    return frente.diferencia > 0 ? { texto: "Sobran " + cuanto, tipo: "sobran" } : { texto: "Faltan " + cuanto, tipo: "faltan" };
  }

  /**
   * Lo que no cuadra con Siigo, para el contador. Lo contado se suma por código Siigo (si un producto quedó en dos filas, cuenta una vez).
   * Primero faltan y sobran, luego los códigos que no están en Siigo, los que Siigo no tiene con cantidad y los productos sin código.
   * [{ codigo, nombre, referencia, bodegas, siigo, contado, diferencia, que, compra, valor, filas }]
   */
  function diferencias(catalogo, productos) {
    const grupos = new Map();
    const sinCodigo = [];
    productos.forEach((producto) => {
      const codigo = String(producto.siigo || "").trim();
      if (!codigo) { sinCodigo.push(producto); return; }
      if (!grupos.has(codigo)) grupos.set(codigo, []);
      grupos.get(codigo).push(producto);
    });
    const orden = { Faltan: 0, Sobran: 1, "No está en Siigo": 2, "Siigo sin cantidad": 3, "Sin código Siigo": 4 };
    const filas = [];
    grupos.forEach((lista, codigo) => {
      const contado = App.numeros.redondear(lista.reduce((suma, producto) => suma + (producto.stock || 0), 0));
      const frente = frenteASiigo(catalogo, codigo, contado);
      if (frente.tipo === "igual") return;
      const siigo = frente.producto;
      const que = frente.tipo === "falta" ? "No está en Siigo" : frente.diferencia === null ? "Siigo sin cantidad" : frente.diferencia > 0 ? "Sobran" : "Faltan";
      filas.push(fila(lista, {
        codigo, nombre: siigo ? siigo.nombre : lista[0].nombre, referencia: siigo ? siigo.referencia : lista[0].sku,
        bodegas: siigo ? siigo.bodegas : [], siigo: frente.siigo, contado, diferencia: frente.diferencia, que
      }));
    });
    sinCodigo.forEach((producto) => filas.push(fila([producto], {
      codigo: "", nombre: producto.nombre, referencia: producto.sku, bodegas: [], siigo: null, contado: producto.stock, diferencia: null, que: "Sin código Siigo"
    })));
    return filas.sort((a, b) => orden[a.que] - orden[b.que] || comparar(a.codigo, b.codigo) || comparar(a.filas, b.filas));
  }

  /** La compra (la primera que se sepa) y lo que vale la diferencia a ese precio. */
  function fila(lista, datos) {
    const conCompra = lista.find((producto) => typeof producto.precioCompra === "number");
    const compra = conCompra ? conCompra.precioCompra : null;
    const valor = compra === null || datos.diferencia === null ? null : Math.round(datos.diferencia * compra);
    return { ...datos, compra, valor, filas: lista.map((producto) => producto.codigo).join(", ") };
  }

  App.catalogo = { armar, buscar, clave, porLectura, conBarras, porCodigo, frenteASiigo, describirDiferencia, diferencias };
})(globalThis.App = globalThis.App || {});
