/*
 * La plantilla de Excel de Siigo para modificar productos existentes, llena con las correcciones guardadas.
 * Se usa la que la persona baja de Siigo: se le cambian solo las casillas corregidas, y las columnas y el formato quedan como
 * Siigo los dio. Cada archivo lleva solo los productos que cambian, hasta 500 (lo que recibe Siigo de una vez).
 */
(function (App) {
  "use strict";

  const MAXIMO = 500;
  const BUSCAR_HASTA = 15; // filas de arriba donde puede estar el encabezado

  /** Qué dato es cada título de columna (ya sin tildes ni mayúsculas). «Código de barras» no es el código del producto. */
  const TITULOS = {
    codigo: (t) => /^(codigo|cod)\b/.test(t) && !/barra|grupo|unidad|impuesto|cuenta|bodega|lista|arancel|tarifa|clasific|categor|retencion|iva|cliente|proveedor/.test(t),
    nombre: (t) => /^nombre\b/.test(t) && !/grupo|marca|unidad|bodega|lista|cuenta|categor|clasific/.test(t),
    referencia: (t) => /\breferencia\b/.test(t),
    marca: (t) => /^marca\b/.test(t),
    barras: (t) => /\bbarras?\b/.test(t)
  };

  /** «Código del producto (obligatorio)*» → «codigo del producto» */
  function titulo(texto) {
    return App.textos.limpiar(App.textos.comparable(texto).replace(/\([^)]*\)/g, " ").replace(/[*:._]/g, " "));
  }

  /** Para encontrar un producto por su código: como lo compara la app y sin ceros adelante (Excel los quita a los números). */
  function claveCodigo(codigo) {
    return App.catalogo.clave(codigo).replace(/^0+(?=\d)/, "");
  }

  /** Las columnas que se reconocen en una fila: { dato: { columna, titulo } }. */
  function columnasDe(fila) {
    const columnas = {};
    fila.celdas.forEach((celda) => {
      const t = titulo(celda.texto);
      if (!t) return;
      Object.entries(TITULOS).forEach(([dato, es]) => {
        if (!columnas[dato] && es(t)) columnas[dato] = { columna: celda.columna, titulo: App.textos.limpiar(celda.texto) };
      });
    });
    return columnas;
  }

  /**
   * Lo que trae la plantilla: { hoja, encabezado (número de fila), columnas: { dato: { columna, titulo } }, otras: [títulos sin dato],
   * productos: Map(código → fila), repetidos }. La hoja es la primera visible con una columna de código en su encabezado.
   */
  function leer(libro) {
    for (const datos of libro.hojas.filter((h) => !h.oculta)) {
      const hoja = App.xlsx.leerHoja(libro, datos.ruta);
      let mejor = null;
      hoja.filas.filter((fila) => fila.numero <= BUSCAR_HASTA).forEach((fila) => {
        const columnas = columnasDe(fila);
        const cuantas = Object.keys(columnas).length;
        if (columnas.codigo && (!mejor || cuantas > mejor.cuantas)) mejor = { fila, columnas, cuantas };
      });
      if (!mejor) continue;
      const usadas = new Set(Object.values(mejor.columnas).map((c) => c.columna));
      const otras = mejor.fila.celdas.filter((celda) => !usadas.has(celda.columna) && App.textos.limpiar(celda.texto)).map((celda) => App.textos.limpiar(celda.texto));
      const productos = new Map();
      let repetidos = 0;
      hoja.filas.filter((fila) => fila.numero > mejor.fila.numero).forEach((fila) => {
        const celda = fila.celdas.find((c) => c.columna === mejor.columnas.codigo.columna);
        const clave = celda ? claveCodigo(celda.texto) : "";
        if (!clave) return;
        if (productos.has(clave)) repetidos++;
        else productos.set(clave, fila);
      });
      return { hoja, nombreHoja: datos.nombre, encabezado: mejor.fila.numero, columnas: mejor.columnas, otras, productos, repetidos };
    }
    throw new Error("no tiene la columna del código del producto: ¿es la plantilla de Siigo para modificar productos?");
  }

  function textoEn(fila, columna) {
    const celda = fila.celdas.find((c) => c.columna === columna);
    return celda ? celda.texto : "";
  }

  /**
   * Qué va en la plantilla. guardados: las correcciones ([{ codigo, valores, antes }]); catalogo: la copia de Siigo, para las
   * plantillas que vienen sin productos. Devuelve { filas: [{ fila, cambios: Map(columna → texto), codigo }], faltan, sinColumna,
   * distintos, yaEstaban, vacia }:
   *   faltan: correcciones de productos que la plantilla no trae (son de otro grupo de inventario);
   *   sinColumna: { dato: cuántas } que no caben porque la plantilla no trae esa columna;
   *   distintos: datos que en la plantilla ya no están como cuando se corrigieron (cambiaron en Siigo): no se pisan;
   *   yaEstaban: datos que la plantilla ya trae corregidos.
   */
  function preparar(lectura, guardados, catalogo) {
    const resultado = { filas: [], faltan: [], sinColumna: {}, distintos: [], yaEstaban: 0, vacia: lectura.productos.size === 0 };
    guardados.filter((guardado) => Object.keys(guardado.valores || {}).length).forEach((guardado) => {
      const cambios = new Map();
      if (resultado.vacia) {
        // Sin productos en la plantilla: se escribe cada fila entera con lo que dice la copia de Siigo y lo corregido.
        const producto = App.catalogo.porCodigo(catalogo, guardado.codigo);
        if (!producto) { resultado.faltan.push(guardado); return; }
        cambios.set(lectura.columnas.codigo.columna, producto.codigo);
        Object.entries(lectura.columnas).forEach(([dato, { columna }]) => {
          if (dato === "codigo") return;
          cambios.set(columna, Object.hasOwn(guardado.valores, dato) ? guardado.valores[dato] : String(producto[dato] ?? ""));
        });
        Object.keys(guardado.valores).forEach((dato) => { if (!lectura.columnas[dato]) contar(resultado.sinColumna, dato); });
        resultado.filas.push({ fila: null, cambios, codigo: guardado.codigo });
        return;
      }
      const fila = lectura.productos.get(claveCodigo(guardado.codigo));
      if (!fila) { resultado.faltan.push(guardado); return; }
      Object.entries(guardado.valores).forEach(([dato, nuevo]) => {
        const columna = lectura.columnas[dato];
        if (!columna) { contar(resultado.sinColumna, dato); return; }
        const actual = textoEn(fila, columna.columna);
        if (actual.trim() === nuevo) resultado.yaEstaban++;
        else if (App.textos.limpiar(actual) !== App.textos.limpiar(guardado.antes[dato] || "")) resultado.distintos.push({ codigo: guardado.codigo, dato, actual, nuevo });
        else cambios.set(columna.columna, nuevo);
      });
      if (cambios.size) resultado.filas.push({ fila, cambios, codigo: guardado.codigo });
    });
    return resultado;
  }

  function contar(lista, dato) { lista[dato] = (lista[dato] || 0) + 1; }

  /**
   * Los archivos listos para subir a Siigo: [{ bytes, cuantos, desde, hasta }], de hasta 500 productos cada uno.
   * solo: para probar, nada más los primeros (Siigo los muestra antes de importar).
   */
  async function llenar(libro, lectura, filas, { solo = Infinity, maximo = MAXIMO } = {}) {
    const elegidas = filas.slice(0, solo);
    const archivos = [];
    for (let desde = 0; desde < elegidas.length; desde += maximo) {
      const tanda = elegidas.slice(desde, desde + maximo);
      const xml = App.xlsx.hojaConFilas(libro, lectura.hoja, lectura.encabezado, tanda);
      archivos.push({ bytes: await App.xlsx.armar(libro, { [lectura.hoja.ruta]: xml }), cuantos: tanda.length, desde: desde + 1, hasta: desde + tanda.length });
    }
    return archivos;
  }

  App.plantilla = { MAXIMO, leer, preparar, llenar, titulo, claveCodigo };
})(globalThis.App = globalThis.App || {});
