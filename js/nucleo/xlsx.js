/*
 * Leer y llenar un libro de Excel (.xlsx) sin cambiarle el formato: la plantilla de Siigo pide no tocar sus columnas.
 * Se trabaja sobre el XML tal como viene: solo se reescriben las filas y las casillas que cambian. El resto del libro
 * (estilos, listas, hojas ocultas, comentarios del encabezado) sale igual.
 */
(function (App) {
  "use strict";

  const PRINCIPAL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument";

  /* ---------- XML ---------- */

  const ATRIBUTO = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  const NOMBRADAS = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

  function atributos(texto) {
    const lista = {};
    for (const m of String(texto || "").matchAll(ATRIBUTO)) lista[m[1]] = sinEntidades(m[2] !== undefined ? m[2] : m[3]);
    return lista;
  }

  function sinEntidades(texto) {
    return texto.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(amp|lt|gt|quot|apos));/gi,
      (todo, hex, dec, nombre) => (hex ? String.fromCodePoint(parseInt(hex, 16)) : dec ? String.fromCodePoint(Number(dec)) : NOMBRADAS[nombre.toLowerCase()]));
  }

  /** Para escribir texto dentro del XML. Los caracteres de control no caben en un XML: se quitan. */
  function conEntidades(texto) {
    return String(texto).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, "")
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  /** Excel guarda algunos caracteres como «_x000D_»; uno escrito así a propósito va como «_x005F_x…». */
  const deExcel = (texto) => texto.replace(/_x([0-9a-f]{4})_/gi, (todo, hex) => String.fromCharCode(parseInt(hex, 16)));
  const aExcel = (texto) => texto.replace(/_(?=x[0-9a-f]{4}_)/gi, "_x005F_");

  /** El texto de un <si> o un <is>: puede venir en varios trozos con formato. Las guías de lectura (rPh) no cuentan. */
  function textoRico(xml) {
    const limpio = String(xml || "").replace(/<((?:\w+:)?)rPh\b[\s\S]*?<\/\1rPh>/g, "");
    let texto = "";
    for (const m of limpio.matchAll(/<(?:\w+:)?t\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?t>)/g)) texto += m[1] ? sinEntidades(m[1]) : "";
    return deExcel(texto);
  }

  const texto = (bytes) => new TextDecoder().decode(bytes);
  const bytes = (cadena) => new TextEncoder().encode(cadena);

  /* ---------- Columnas: «A» es 1, «AB» es 28 ---------- */

  function numeroDeColumna(letras) {
    let n = 0;
    for (const letra of letras.toUpperCase()) n = n * 26 + letra.charCodeAt(0) - 64;
    return n;
  }

  function letrasDeColumna(numero) {
    let letras = "";
    for (let n = numero; n > 0; n = Math.floor((n - 1) / 26)) letras = String.fromCharCode(65 + ((n - 1) % 26)) + letras;
    return letras;
  }

  /* ---------- El libro ---------- */

  /** Ruta de un archivo del libro a partir de la carpeta del que lo nombra («xl/», «worksheets/sheet1.xml» → «xl/worksheets/sheet1.xml»). */
  function resolver(carpeta, destino) {
    const partes = (destino.startsWith("/") ? destino.slice(1) : carpeta + destino).split("/");
    const ruta = [];
    partes.forEach((parte) => { if (parte === "..") ruta.pop(); else if (parte && parte !== ".") ruta.push(parte); });
    return ruta.join("/");
  }

  function relaciones(libro, ruta) {
    const carpeta = ruta.slice(0, ruta.lastIndexOf("/") + 1);
    const archivo = carpeta + "_rels/" + ruta.slice(carpeta.length) + ".rels";
    const xml = libro.leer(archivo);
    if (!xml) return [];
    return [...xml.matchAll(/<(?:\w+:)?Relationship\b([^>]*?)\/?>/g)].map((m) => {
      const a = atributos(m[1]);
      return { id: a.Id, tipo: a.Type || "", ruta: a.TargetMode === "External" ? "" : resolver(carpeta, a.Target || "") };
    });
  }

  /**
   * { archivos, hojas: [{ nombre, ruta, oculta }], compartidos } de los bytes de un .xlsx.
   * compartidos: los textos que las casillas nombran por número (sharedStrings).
   */
  async function abrir(datos) {
    const archivos = await App.zip.abrir(datos);
    const porNombre = new Map(archivos.map((archivo) => [archivo.nombre, archivo]));
    const libro = {
      archivos,
      leer: (ruta) => (porNombre.has(ruta) ? texto(porNombre.get(ruta).datos) : ""),
      hojas: [],
      compartidos: [],
      rutaCompartidos: "",
      nuevos: [],             // textos que se agregan al llenar
      indiceNuevos: new Map()
    };
    const raiz = relaciones(libro, "").find((r) => r.tipo === PRINCIPAL);
    const rutaLibro = raiz ? raiz.ruta : "xl/workbook.xml";
    const xmlLibro = libro.leer(rutaLibro);
    if (!xmlLibro) throw new Error("no es un libro de Excel (.xlsx)");
    const rels = relaciones(libro, rutaLibro);
    libro.rutaLibro = rutaLibro;
    libro.hojas = [...xmlLibro.matchAll(/<(?:\w+:)?sheet\b([^>]*?)\/?>/g)].map((m) => {
      const a = atributos(m[1]);
      const id = Object.keys(a).find((clave) => /(^|:)id$/.test(clave) && clave !== "sheetId");
      const rel = rels.find((r) => r.id === a[id]);
      return { nombre: a.name || "", ruta: rel ? rel.ruta : "", oculta: Boolean(a.state && a.state !== "visible") };
    }).filter((hoja) => hoja.ruta && porNombre.has(hoja.ruta));
    const compartidos = rels.find((r) => /\/sharedStrings$/.test(r.tipo));
    if (compartidos && porNombre.has(compartidos.ruta)) {
      libro.rutaCompartidos = compartidos.ruta;
      const xml = libro.leer(compartidos.ruta);
      libro.compartidos = [...xml.matchAll(/<(?:\w+:)?si\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?si>)/g)].map((m) => textoRico(m[1]));
    }
    return libro;
  }

  /* ---------- Una hoja ---------- */

  /**
   * La hoja, partida en lo de antes de las filas, las filas y lo de después.
   * filas: [{ numero, celdas: [{ columna, texto, estilo }] }]. Lo demás lo usa hojaConFilas para volver a armarla.
   */
  function leerHoja(libro, ruta) {
    const xml = libro.leer(ruta);
    const apertura = /<((?:\w+:)?)sheetData\b([^>]*?)(\/?)>/.exec(xml);
    if (!apertura) throw new Error("la hoja está dañada");
    const prefijo = apertura[1];
    const vacia = apertura[3] === "/";
    const inicio = apertura.index + apertura[0].length;
    const cierre = vacia ? inicio : xml.indexOf("</" + prefijo + "sheetData>", inicio);
    if (cierre < 0) throw new Error("la hoja está dañada");
    const hoja = {
      ruta, prefijo,
      antes: vacia ? xml.slice(0, apertura.index) + "<" + prefijo + "sheetData" + apertura[2] + ">" : xml.slice(0, inicio),
      despues: vacia ? "</" + prefijo + "sheetData>" + xml.slice(inicio) : xml.slice(cierre),
      filas: [],
      estilos: estilosDeColumnas(xml)
    };
    let anterior = 0;
    for (const m of xml.slice(inicio, cierre).matchAll(/<((?:\w+:)?)row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1row>)/g)) {
      const a = atributos(m[2]);
      const numero = a.r ? Number(a.r) : anterior + 1;
      anterior = numero;
      hoja.filas.push(leerFila(libro, numero, m[2], m[3] || "", m[0]));
    }
    return hoja;
  }

  function leerFila(libro, numero, crudos, interior, xml) {
    const celdas = [];
    let columna = 0;
    for (const m of interior.matchAll(/<((?:\w+:)?)c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1c>)/g)) {
      const a = atributos(m[2]);
      const ref = /^([A-Za-z]+)\d*$/.exec(a.r || "");
      columna = ref ? numeroDeColumna(ref[1]) : columna + 1;
      celdas.push({ columna, texto: valor(libro, a, m[3] || ""), estilo: a.s || "", xml: m[0] });
    }
    const resto = interior.replace(/<((?:\w+:)?)c\b[^>]*?(?:\/>|>[\s\S]*?<\/\1c>)/g, "").trim(); // lo que no es casilla (extLst)
    return { numero, crudos, celdas, resto, xml };
  }

  function valor(libro, a, interior) {
    const tipo = a.t || "n";
    if (tipo === "inlineStr") return textoRico((/<(?:\w+:)?is\b[^>]*>([\s\S]*?)<\/(?:\w+:)?is>/.exec(interior) || [])[1]);
    const v = /<(?:\w+:)?v\b[^>]*>([\s\S]*?)<\/(?:\w+:)?v>/.exec(interior);
    const crudo = v ? sinEntidades(v[1]) : "";
    if (tipo === "s") return crudo === "" ? "" : libro.compartidos[Number(crudo)] ?? "";
    if (tipo === "str") return deExcel(crudo);
    return crudo;
  }

  /** El estilo que cada columna le da a una casilla nueva (<col style>), por número de columna. */
  function estilosDeColumnas(xml) {
    const estilos = new Map();
    for (const m of xml.matchAll(/<(?:\w+:)?col\b([^>]*?)\/?>/g)) {
      const a = atributos(m[1]);
      if (!a.style || !a.min) continue;
      for (let c = Number(a.min); c <= Number(a.max || a.min) && c - Number(a.min) < 2000; c++) estilos.set(c, a.style);
    }
    return estilos;
  }

  /** El número que tendrá ese texto entre los textos compartidos del libro (o null si el libro no los usa). */
  function compartido(libro, cadena) {
    if (!libro.rutaCompartidos) return null;
    if (!libro.indiceNuevos.has(cadena)) {
      libro.indiceNuevos.set(cadena, libro.compartidos.length + libro.nuevos.length);
      libro.nuevos.push(cadena);
    }
    return libro.indiceNuevos.get(cadena);
  }

  /** Una casilla con ese texto. Vacía: sin valor, con su estilo. */
  function celdaDeTexto(libro, prefijo, ref, estilo, cadena) {
    const s = estilo ? ' s="' + conEntidades(estilo) + '"' : "";
    if (cadena === "") return "<" + prefijo + "c r=\"" + ref + "\"" + s + "/>";
    const indice = compartido(libro, cadena);
    if (indice !== null) return "<" + prefijo + "c r=\"" + ref + "\"" + s + " t=\"s\"><" + prefijo + "v>" + indice + "</" + prefijo + "v></" + prefijo + "c>";
    return "<" + prefijo + "c r=\"" + ref + "\"" + s + " t=\"inlineStr\"><" + prefijo + "is><" + prefijo + "t xml:space=\"preserve\">" +
      conEntidades(aExcel(cadena)) + "</" + prefijo + "t></" + prefijo + "is></" + prefijo + "c>";
  }

  /** La misma casilla en otra fila. Una fórmula se deja como su valor: sin las demás filas no tendría sentido. */
  function moverCelda(celda, fila) {
    let xml = celda.xml.replace(/^(<(?:\w+:)?c\b[^>]*?\br=")([A-Za-z]+)\d*(")/, "$1$2" + fila + "$3");
    if (/<(?:\w+:)?f\b/.test(xml)) {
      xml = xml.replace(/<((?:\w+:)?)f\b[^>]*?(?:\/>|>[\s\S]*?<\/\1f>)/g, "");
      if (/^<(?:\w+:)?c\b[^>]*?\bt="str"/.test(xml)) {
        const prefijo = /^<((?:\w+:)?)c/.exec(xml)[1];
        xml = xml.replace(/^(<(?:\w+:)?c\b[^>]*?\bt=")str(")/, "$1inlineStr$2")
          .replace(/<((?:\w+:)?)v\b[^>]*>([\s\S]*?)<\/\1v>/, (todo, p, v) => "<" + prefijo + "is><" + prefijo + "t xml:space=\"preserve\">" + v + "</" + prefijo + "t></" + prefijo + "is>");
      }
    }
    return xml;
  }

  /**
   * El XML de la hoja con las filas de arriba (hasta la fila «fijas», como el encabezado) y debajo, en orden, las filas pedidas:
   * [{ fila (una de hoja.filas, o null para una nueva), cambios: Map columna → texto }]. Se numeran seguidas desde fijas + 1.
   * Lo que dependía de las filas que ya no están (celdas unidas, vínculos) se quita; el tamaño de la hoja se ajusta.
   */
  function hojaConFilas(libro, hoja, fijas, pedidas) {
    const p = hoja.prefijo;
    const arriba = hoja.filas.filter((fila) => fila.numero <= fijas).map((fila) => fila.xml); // el encabezado, tal cual
    const abajo = pedidas.map(({ fila, cambios }, k) => armarFila(libro, hoja, fila, fijas + 1 + k, cambios));
    const ultima = fijas + pedidas.length;
    const antes = hoja.antes.replace(/(<(?:\w+:)?dimension\b[^>]*?\bref=")([A-Za-z]+\d+):([A-Za-z]+)\d+(")/, "$1$2:$3" + Math.max(ultima, 1) + "$4");
    const despues = quitarFuera(quitarFuera(hoja.despues, "mergeCell", "mergeCells", fijas), "hyperlink", "hyperlinks", fijas);
    return antes + arriba.join("") + abajo.join("") + despues.replace(/^<\/(?:\w+:)?sheetData>/, "</" + p + "sheetData>");
  }

  function armarFila(libro, hoja, fila, numero, cambios) {
    const p = hoja.prefijo;
    const celdas = (fila ? fila.celdas : []).map((celda) => ({ columna: celda.columna, xml: moverCelda(celda, numero), estilo: celda.estilo }));
    cambios.forEach((cadena, columna) => {
      const ref = letrasDeColumna(columna) + numero;
      const actual = celdas.find((celda) => celda.columna === columna);
      const estilo = actual ? actual.estilo : hoja.estilos.get(columna) || "";
      const xml = celdaDeTexto(libro, p, ref, estilo, cadena);
      if (actual) actual.xml = xml;
      else celdas.push({ columna, xml, estilo });
    });
    celdas.sort((a, b) => a.columna - b.columna);
    // «spans» dice entre qué columnas hay casillas: con casillas nuevas ya no sería cierto, y es opcional.
    const propios = fila ? fila.crudos.replace(/\s+spans="[^"]*"/, "") : "";
    const crudos = /\br="\d*"/.test(propios) ? propios.replace(/\br="\d*"/, 'r="' + numero + '"') : ' r="' + numero + '"' + propios;
    const interior = celdas.map((celda) => celda.xml).join("") + (fila ? fila.resto : "");
    return "<" + p + "row" + crudos.replace(/\s+$/, "") + (interior ? ">" + interior + "</" + p + "row>" : "/>");
  }

  /** Quita de la lista («mergeCells», «hyperlinks») lo que toca filas debajo de «hasta». Si no queda nada, la lista entera. */
  function quitarFuera(xml, elemento, lista, hasta) {
    return xml.replace(new RegExp("<((?:\\w+:)?)" + lista + "\\b([^>]*?)>([\\s\\S]*?)<\\/\\1" + lista + ">"), (todo, p, crudos, interior) => {
      const quedan = [...interior.matchAll(new RegExp("<(?:\\w+:)?" + elemento + "\\b[^>]*?(?:\\/>|>[\\s\\S]*?<\\/(?:\\w+:)?" + elemento + ">)", "g"))]
        .map((m) => m[0]).filter((parte) => {
          const ref = /\bref="([^"]*)"/.exec(parte);
          const filas = ref ? [...ref[1].matchAll(/[A-Za-z]+(\d+)/g)].map((n) => Number(n[1])) : [];
          return filas.length && Math.max(...filas) <= hasta;
        });
      if (!quedan.length) return "";
      return "<" + p + lista + crudos.replace(/\bcount="\d*"/, 'count="' + quedan.length + '"') + ">" + quedan.join("") + "</" + p + lista + ">";
    });
  }

  /* ---------- Guardar ---------- */

  /** Los textos compartidos con los que se agregaron al llenar. */
  function compartidosConNuevos(libro) {
    const xml = libro.leer(libro.rutaCompartidos);
    const p = (/<((?:\w+:)?)sst\b/.exec(xml) || ["", ""])[1];
    const total = libro.compartidos.length + libro.nuevos.length;
    const nuevos = libro.nuevos.map((cadena) => "<" + p + "si><" + p + "t xml:space=\"preserve\">" + conEntidades(aExcel(cadena)) + "</" + p + "t></" + p + "si>").join("");
    const conLista = /<\/(?:\w+:)?sst>\s*$/.test(xml)
      ? xml.replace(/<\/((?:\w+:)?)sst>\s*$/, nuevos + "</$1sst>")
      : xml.replace(/<((?:\w+:)?)sst\b([^>]*?)\/>/, "<$1sst$2>" + nuevos + "</$1sst>");
    return conLista.replace(/(<(?:\w+:)?sst\b[^>]*?)\buniqueCount="\d*"/, "$1uniqueCount=\"" + total + "\"")
      .replace(/(<(?:\w+:)?sst\b[^>]*?)\bcount="\d*"/, "$1count=\"" + total + "\"");
  }

  /**
   * Los bytes del libro con esas hojas cambiadas ({ ruta: xml }). La cadena de cálculo (calcChain) se quita:
   * Excel la rehace al abrir, y si nombrara casillas que ya no tienen fórmula pediría reparar el libro.
   */
  async function armar(libro, hojas) {
    const cadena = libro.archivos.find((archivo) => /(^|\/)calcChain\.xml$/.test(archivo.nombre));
    const salida = [];
    for (const archivo of libro.archivos) {
      if (archivo === cadena) continue;
      let nuevo = null;
      if (Object.hasOwn(hojas, archivo.nombre)) nuevo = hojas[archivo.nombre];
      else if (archivo.nombre === libro.rutaCompartidos && libro.nuevos.length) nuevo = compartidosConNuevos(libro);
      else if (cadena && archivo.nombre === "[Content_Types].xml") {
        nuevo = libro.leer(archivo.nombre).replace(/<(?:\w+:)?Override\b[^>]*?PartName="\/[^"]*calcChain\.xml"[^>]*?\/>/g, "");
      } else if (cadena && /_rels\/[^/]+\.rels$/.test(archivo.nombre) && /calcChain/.test(libro.leer(archivo.nombre))) {
        nuevo = libro.leer(archivo.nombre).replace(/<(?:\w+:)?Relationship\b[^>]*?Target="[^"]*calcChain\.xml"[^>]*?\/>/g, "");
      }
      salida.push({ nombre: archivo.nombre, datos: nuevo === null ? archivo.datos : bytes(nuevo) });
    }
    return App.zip.armar(salida);
  }

  App.xlsx = { abrir, leerHoja, hojaConFilas, armar, numeroDeColumna, letrasDeColumna };
})(globalThis.App = globalThis.App || {});
