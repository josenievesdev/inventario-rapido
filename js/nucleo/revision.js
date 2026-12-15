/*
 * Qué conviene arreglar en Siigo, sacado de la copia del catálogo. Sin pantalla ni internet.
 * Solo señala y propone: nada se cambia solo. Se revisan los productos activos.
 */
(function (App) {
  "use strict";

  const SIN_PESO = new Set(["de", "del", "el", "la", "los", "las"]); // «TUBO DE 1/2» y «TUBO 1/2» son lo mismo
  const MARCA_DESDE = 3; // una referencia sin números repetida en tantos productos no es una referencia

  /* El orden en que se muestran: primero lo que más enreda al buscar y al contar. */
  const PUNTOS = [
    ["repetidos", "Posibles repetidos", "El mismo producto escrito de varias maneras: las existencias quedan repartidas. Míralos antes de decidir, pueden ser distintos."],
    ["barrasRepetidas", "Mismo código de barras", "Al escanear no se sabe cuál de los dos es."],
    ["marcaEnReferencia", "Referencia que no parece de fábrica", "Se repite en varios productos y no tiene números: suele ser la marca. La marca tiene su propia casilla en Siigo."],
    ["nombres", "Nombres con minúsculas o espacios de más", "Se propone el mismo nombre en mayúsculas y sin espacios sobrantes."],
    ["negativos", "Cantidad negativa", "Algo se registró mal: quizá falta una compra o se facturó otro producto."],
    ["sinPrecio", "Sin precio", "No se sabe en cuánto venderlo."],
    ["sinBarras", "Sin código de barras", "La cámara y el lector solo lo encuentran por su código o referencia."]
  ];

  /**
   * Las palabras del nombre sin importar orden, tildes, mayúsculas, signos ni espacios entre número y unidad.
   * «Cable #12 rojo» y «CABLE ROJO 12» dan lo mismo; «1/2» y «2,5» se conservan enteros.
   */
  function huella(nombre) {
    const palabras = App.textos.comparable(nombre)
      .replace(/(\d),(?=\d)/g, "$1.")
      .replace(/([a-z])(?=\d)/g, "$1 ")
      .replace(/(\d)(?=[a-z])/g, "$1 ")
      .match(/\d+(?:[./]\d+)*|[a-z]+/g) || [];
    return palabras.filter((palabra) => !SIN_PESO.has(palabra)).sort().join(" ");
  }

  const ordenado = (nombre) => App.textos.limpiar(nombre).toLocaleUpperCase("es");

  function agrupar(productos, clave) {
    const grupos = new Map();
    productos.forEach((producto) => {
      const k = clave(producto);
      if (!k) return;
      if (!grupos.has(k)) grupos.set(k, []);
      grupos.get(k).push(producto);
    });
    return grupos;
  }

  /**
   * { revisados, puntos: [{ clave, titulo, porque, casos: [{ producto, nota, grupo }] }], productos: [{ producto, problemas,
   * nombre, marca, grupo }] }. Solo vienen los puntos con algo y, en productos, los que tienen algo más que la falta del código
   * de barras, en el orden del catálogo.
   * nombre y marca son lo propuesto, o "" si no se propone cambio. grupo: número del grupo de repetidos, o null.
   */
  function analizar(catalogo) {
    const activos = catalogo ? catalogo.productos.filter((producto) => producto.activo !== "No") : [];
    const casos = Object.fromEntries(PUNTOS.map(([clave]) => [clave, []]));
    const fichas = new Map();
    const anotar = (clave, producto, nota = "", propuesta = {}) => {
      casos[clave].push({ producto, nota, grupo: propuesta.grupo || null });
      if (!fichas.has(producto)) fichas.set(producto, { producto, problemas: [], nombre: "", marca: "", grupo: null });
      const ficha = fichas.get(producto);
      ficha.problemas.push(PUNTOS.find((punto) => punto[0] === clave)[1]);
      Object.assign(ficha, propuesta);
    };

    let grupo = 0;
    agrupar(activos, (p) => huella(p.nombre)).forEach((lista) => {
      if (lista.length < 2) return;
      grupo++;
      lista.forEach((producto) => anotar("repetidos", producto, "Grupo " + grupo + " · " + lista.length + " parecidos", { grupo }));
    });

    agrupar(activos, (p) => App.catalogo.clave(p.barras)).forEach((lista) => {
      if (lista.length < 2) return;
      lista.forEach((producto) => anotar("barrasRepetidas", producto, "Barras " + producto.barras + " · en " + lista.length + " productos"));
    });

    const sinNumeros = (p) => { const r = App.textos.comparable(p.referencia); return r && !/\d/.test(r) ? r : ""; };
    const marcas = new Set(activos.map((p) => App.textos.comparable(p.marca)).filter(Boolean));
    agrupar(activos, sinNumeros).forEach((lista, referencia) => {
      if (lista.length < MARCA_DESDE && !marcas.has(referencia)) return;
      // «N/A», «SIN REF» o «---»: no es una marca, solo una referencia vacía.
      const relleno = /^(n\/?a|no|ninguna?|sin\b.*|[\W_x]+)$/.test(referencia);
      lista.forEach((producto) => anotar("marcaEnReferencia", producto, "Referencia «" + producto.referencia + "» en " + lista.length + " productos",
        producto.marca || relleno ? {} : { marca: ordenado(producto.referencia) }));
    });

    activos.forEach((producto) => {
      const nombre = ordenado(producto.nombre);
      if (nombre !== producto.nombre) anotar("nombres", producto, "Quedaría: " + nombre, { nombre });
      const bajo = [producto.disponible, ...producto.bodegas].filter((n) => n !== null && n < 0);
      if (bajo.length) anotar("negativos", producto, donde(catalogo, producto));
      if (catalogo.listas.length && !producto.precios.some((precio) => precio > 0)) anotar("sinPrecio", producto);
      if (!App.catalogo.clave(producto.barras) && !/^serv/i.test(producto.tipo)) anotar("sinBarras", producto);
    });

    // Sin código de barras están casi todos: eso tiene su propia lista y no cuenta como dato por arreglar.
    const soloBarras = PUNTOS.find((punto) => punto[0] === "sinBarras")[1];
    return {
      revisados: activos.length,
      puntos: PUNTOS.map(([clave, titulo, porque]) => ({ clave, titulo, porque, casos: casos[clave] })).filter((punto) => punto.casos.length),
      productos: activos.filter((producto) => fichas.has(producto)).map((producto) => fichas.get(producto))
        .filter((ficha) => ficha.problemas.some((problema) => problema !== soloBarras))
    };
  }

  /** «CR 9: −3 · Disponible: −1» */
  function donde(catalogo, producto) {
    const partes = catalogo.bodegas.map((bodega, k) => [bodega.nombre, producto.bodegas[k]]);
    partes.push(["Disponible", producto.disponible]);
    return partes.filter(([, n]) => n !== null && n < 0).map(([nombre, n]) => nombre + ": " + App.numeros.mostrar(n)).join(" · ");
  }

  App.revision = { analizar, huella };
})(globalThis.App = globalThis.App || {});
