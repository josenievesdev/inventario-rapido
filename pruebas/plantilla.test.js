/* Corregir productos y llenar la plantilla de Excel de Siigo, sin pantalla. Ejecutar desde la carpeta del proyecto: node --test */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

// Cada archivo de pruebas corre en su propio proceso: los módulos van directo al global, como en el navegador.
const raiz = path.join(__dirname, "..");
["nucleo/eventos", "nucleo/textos", "nucleo/numeros", "nucleo/catalogo", "nucleo/csv", "nucleo/revision", "nucleo/zip", "nucleo/xlsx",
  "nucleo/plantilla", "nucleo/correcciones"].forEach((archivo) => {
  vm.runInThisContext(fs.readFileSync(path.join(raiz, "js", archivo + ".js"), "utf8"), { filename: archivo });
});
const App = globalThis.App;
const igual = (a, b) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b);
const xml = (texto) => new TextEncoder().encode(texto);
const leerTexto = (bytes) => new TextDecoder().decode(bytes);

/* ---------- Una plantilla como la de Siigo, armada a mano ---------- */

const ESPACIO = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';

/** filas: [[código, nombre, referencia, marca, barras]] de productos. vacia: sin productos. */
function plantilla({ filas = null, prefijo = "", sinCompartidos = false } = {}) {
  const p = prefijo;
  const compartidos = ["Plantilla para modificar productos", "Código del producto (obligatorio)", "Nombre del producto o servicio (obligatorio)",
    "Referencia de fábrica", "Marca", "Código de barras", "Grupo de inventario (obligatorio)"];
  const indice = (texto) => {
    let i = compartidos.indexOf(texto);
    if (i < 0) i = compartidos.push(texto) - 1;
    return i;
  };
  const celda = (ref, texto, estilo = "") => {
    if (texto === "") return "";
    const s = estilo ? ' s="' + estilo + '"' : "";
    if (sinCompartidos) return "<" + p + 'c r="' + ref + '"' + s + ' t="inlineStr"><' + p + "is><" + p + "t>" + texto.replace(/&/g, "&amp;") + "</" + p + "t></" + p + "is></" + p + "c>";
    return "<" + p + 'c r="' + ref + '"' + s + ' t="s"><' + p + "v>" + indice(texto) + "</" + p + "v></" + p + "c>";
  };
  const datos = filas || [
    ["0101001", "toma doble  polo a tierra", "SCHNEIDER", "", "", "TOMAS"],
    ["0101002", "CABLE ROJO 12", "THW12R", "CENTELSA", "7701", "CABLES"],
    ["0101003", "Breaker 1x20A", "SCHNEIDER", "", "", "BREAKERS"],
    ["0101004", "Canaleta 20x12", "DEXSON", "DEXSON", "", "CANALETAS"]
  ];
  let filasXml = "<" + p + 'row r="1" spans="1:6">' + celda("A1", compartidos[0], "1") + "</" + p + "row>" +
    "<" + p + 'row r="2" spans="1:6">' + ["A", "B", "C", "D", "E", "F"].map((letra, k) => celda(letra + "2", compartidos[k + 1], "2")).join("") + "</" + p + "row>";
  datos.forEach((fila, k) => {
    const n = k + 3;
    const [codigo, ...resto] = fila;
    // El código 0101003 viene como número, como lo dejaría Excel (sin el cero de adelante).
    const casillaCodigo = codigo === "0101003" ? "<" + p + 'c r="A' + n + '" s="3"><' + p + "v>101003</" + p + "v></" + p + "c>" : celda("A" + n, codigo, "3");
    // Una fórmula en el grupo de una fila: al moverla se deja su valor.
    const grupo = codigo === "0101004" ? "<" + p + 'c r="F' + n + '" t="str"><' + p + "f>UPPER(\"canaletas\")</" + p + "f><" + p + "v>CANALETAS</" + p + "v></" + p + "c>" : celda("F" + n, resto[4], "3");
    filasXml += "<" + p + 'row r="' + n + '" spans="1:6">' + casillaCodigo + ["B", "C", "D", "E"].map((letra, j) => celda(letra + n, resto[j], "3")).join("") + grupo + "</" + p + "row>";
  });
  const ultima = datos.length + 2;
  const hoja = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<' + p + "worksheet " + (p ? ESPACIO.replace('xmlns="', 'xmlns:' + p.slice(0, -1) + '="') : ESPACIO) + ">" +
    "<" + p + 'dimension ref="A1:F' + ultima + '"/><' + p + "cols><" + p + 'col min="1" max="6" width="24" style="3" customWidth="1"/></' + p + "cols>" +
    "<" + p + "sheetData>" + filasXml + "</" + p + "sheetData>" +
    "<" + p + 'mergeCells count="2"><' + p + 'mergeCell ref="A1:F1"/><' + p + 'mergeCell ref="B4:C4"/></' + p + "mergeCells>" +
    "<" + p + 'dataValidations count="1"><' + p + 'dataValidation type="list" sqref="F3:F1000"><' + p + "formula1>Listas!$A$1:$A$9</" + p + "formula1></" + p + "dataValidation></" + p + "dataValidations>" +
    "</" + p + "worksheet>";
  const archivos = [
    ["[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      (sinCompartidos ? "" : '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>') +
      '<Override PartName="/xl/calcChain.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.calcChain+xml"/></Types>'],
    ["_rels/.rels", '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ["xl/workbook.xml", '<?xml version="1.0" encoding="UTF-8"?><workbook ' + ESPACIO + '><sheets><sheet name="Listas" sheetId="2" state="hidden" r:id="rId2"/>' +
      '<sheet name="Productos" sheetId="1" r:id="rId1"/></sheets></workbook>'],
    ["xl/_rels/workbook.xml.rels", '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="/xl/worksheets/sheet2.xml"/>' +
      (sinCompartidos ? "" : '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>') +
      '<Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/calcChain" Target="calcChain.xml"/></Relationships>'],
    ["xl/worksheets/sheet1.xml", hoja],
    ["xl/worksheets/sheet2.xml", '<?xml version="1.0" encoding="UTF-8"?><worksheet ' + ESPACIO + '><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>TOMAS</t></is></c></row></sheetData></worksheet>'],
    ["xl/calcChain.xml", '<?xml version="1.0" encoding="UTF-8"?><calcChain xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><c r="F6" i="1"/></calcChain>']
  ];
  if (!sinCompartidos) {
    archivos.push(["xl/sharedStrings.xml", '<?xml version="1.0" encoding="UTF-8"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="' + compartidos.length +
      '" uniqueCount="' + compartidos.length + '">' + compartidos.map((t) => "<si><t>" + t.replace(/&/g, "&amp;") + "</t></si>").join("") + "</sst>"]);
  }
  return App.zip.armar(archivos.map(([nombre, texto]) => ({ nombre, datos: xml(texto) })));
}

const catalogo = () => App.catalogo.armar({
  columnas: ["codigo", "nombre", "referencia", "barras", "marca", "activo"].map((clave) => ({ clave, titulo: clave })),
  filas: [
    ["0101001", "toma doble  polo a tierra", "SCHNEIDER", "", "", "Sí"],
    ["0101002", "CABLE ROJO 12", "THW12R", "7701", "CENTELSA", "Sí"],
    ["0101003", "Breaker 1x20A", "SCHNEIDER", "", "", "Sí"],
    ["0101004", "Canaleta 20x12", "DEXSON", "", "DEXSON", "Sí"],
    ["0909090", "PRODUCTO DE OTRO GRUPO", "", "", "", "Sí"]
  ]
});

/* ---------- ZIP ---------- */

test("zip: lo que se arma se vuelve a abrir igual, y la suma de control es la de siempre", async () => {
  assert.equal(App.zip.crc32(xml("123456789")), 0xcbf43926);
  const archivos = [{ nombre: "a.txt", datos: xml("hola ñandú") }, { nombre: "carpeta/", datos: new Uint8Array(0) }, { nombre: "b/c.xml", datos: xml("<x>" + "y".repeat(5000) + "</x>") }];
  const zip = await App.zip.armar(archivos);
  const abiertos = await App.zip.abrir(zip);
  igual(abiertos.map((a) => a.nombre), ["a.txt", "carpeta/", "b/c.xml"]);
  assert.equal(leerTexto(abiertos[0].datos), "hola ñandú");
  assert.equal(leerTexto(abiertos[2].datos).length, 5007);
  assert.ok(zip.length < 400, "comprimido"); // 5.000 «y» se comprimen
  await assert.rejects(App.zip.abrir(xml("no soy un zip")), /no es un archivo de Excel/);
  await assert.rejects(App.zip.abrir(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 1, 2, 3])), /Excel viejo/);
});

/* ---------- Leer la plantilla ---------- */

test("plantilla: encuentra la hoja, el encabezado y cada producto por su código", async () => {
  const libro = await App.xlsx.abrir(await plantilla());
  igual(libro.hojas.map((h) => [h.nombre, h.oculta]), [["Listas", true], ["Productos", false]]);
  const lectura = App.plantilla.leer(libro);
  assert.equal(lectura.nombreHoja, "Productos");
  assert.equal(lectura.encabezado, 2);
  igual(Object.fromEntries(Object.entries(lectura.columnas).map(([dato, c]) => [dato, c.columna])), { codigo: 1, nombre: 2, referencia: 3, marca: 4, barras: 5 });
  igual(lectura.otras, ["Grupo de inventario (obligatorio)"]);
  assert.equal(lectura.productos.size, 4);
  assert.ok(lectura.productos.has(App.plantilla.claveCodigo("0101003")), "el código que Excel dejó como número también se encuentra");
  assert.equal(App.plantilla.titulo("Código del producto (obligatorio)*"), "codigo del producto");
});

test("plantilla: los títulos se reconocen aunque cambien un poco, y el código de barras no es el código", () => {
  // Cada título, en la columna A de una hoja con «Código» en la B, con el dato que debe dar.
  const casos = {
    "Código": "codigo", "CÓDIGO DEL PRODUCTO (Obligatorio)": "codigo", "Cod.": "codigo", "Código de barras": "barras",
    "Nombre del producto o servicio": "nombre", "Referencia de fábrica": "referencia", "Ref. de fábrica / Referencia": "referencia",
    "Marca": "marca", "Código grupo de inventario": "", "Nombre del grupo": "", "Código de impuesto": ""
  };
  Object.entries(casos).forEach(([texto, dato]) => {
    const libroFalso = {
      hojas: [{ nombre: "H", ruta: "h", oculta: false }],
      leer: () => '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>' + texto + '</t></is></c><c r="B1" t="inlineStr"><is><t>Código</t></is></c></row></sheetData></worksheet>',
      compartidos: []
    };
    const lectura = App.plantilla.leer(libroFalso);
    const encontrado = Object.entries(lectura.columnas).find(([, c]) => c.columna === 1);
    assert.equal(encontrado ? encontrado[0] : "", dato, texto);
  });
});

/* ---------- Llenar la plantilla ---------- */

async function llenada(guardados, opciones = {}, armar = {}) {
  const libro = await App.xlsx.abrir(await plantilla(armar));
  const lectura = App.plantilla.leer(libro);
  const preparado = App.plantilla.preparar(lectura, guardados, catalogo());
  const archivos = await App.plantilla.llenar(libro, lectura, preparado.filas, opciones);
  return { preparado, archivos, lectura };
}

const correccion = (codigo, valores, antes) => ({ codigo, valores, antes, cuando: "2026-12-15T10:00:00.000Z" });

test("llenar: solo los productos que cambian, renumerados, con lo demás de la fila y del libro igual", async () => {
  const guardados = [
    correccion("0101001", { nombre: "TOMA DOBLE POLO A TIERRA", referencia: "", marca: "SCHNEIDER" }, { nombre: "toma doble  polo a tierra", referencia: "SCHNEIDER", marca: "" }),
    correccion("0101004", { nombre: "CANALETA 20X12", barras: "7709990000038" }, { nombre: "Canaleta 20x12", barras: "" }),
    correccion("0909090", { nombre: "OTRO" }, { nombre: "PRODUCTO DE OTRO GRUPO" })
  ];
  const { preparado, archivos } = await llenada(guardados);
  igual(preparado.faltan.map((g) => g.codigo), ["0909090"]); // no viene en esta plantilla
  assert.equal(preparado.filas.length, 2);
  assert.equal(archivos.length, 1);
  assert.equal(archivos[0].cuantos, 2);

  const libro = await App.xlsx.abrir(archivos[0].bytes);
  const nombres = libro.archivos.map((a) => a.nombre);
  assert.ok(!nombres.includes("xl/calcChain.xml"), "sin la cadena de cálculo");
  assert.ok(!/calcChain/.test(libro.leer("[Content_Types].xml")) && !/calcChain/.test(libro.leer("xl/_rels/workbook.xml.rels")));
  assert.equal(libro.leer("xl/worksheets/sheet2.xml").includes("TOMAS"), true, "la hoja de listas sigue igual");

  const hoja = App.xlsx.leerHoja(libro, "xl/worksheets/sheet1.xml");
  const textos = hoja.filas.map((fila) => [fila.numero, ...fila.celdas.map((c) => App.xlsx.letrasDeColumna(c.columna) + fila.numero + ":" + c.texto)]);
  igual(textos, [
    [1, "A1:Plantilla para modificar productos"],
    [2, "A2:Código del producto (obligatorio)", "B2:Nombre del producto o servicio (obligatorio)", "C2:Referencia de fábrica", "D2:Marca", "E2:Código de barras", "F2:Grupo de inventario (obligatorio)"],
    [3, "A3:0101001", "B3:TOMA DOBLE POLO A TIERRA", "C3:", "D3:SCHNEIDER", "F3:TOMAS"],
    [4, "A4:0101004", "B4:CANALETA 20X12", "C4:DEXSON", "D4:DEXSON", "E4:7709990000038", "F4:CANALETAS"]
  ]);
  const xmlHoja = libro.leer("xl/worksheets/sheet1.xml");
  assert.match(xmlHoja, /<dimension ref="A1:F4"\/>/);
  assert.match(xmlHoja, /<mergeCells count="1"><mergeCell ref="A1:F1"\/><\/mergeCells>/, "la unión de una fila que ya no está se quita");
  assert.match(xmlHoja, /<dataValidation type="list" sqref="F3:F1000">/, "las listas desplegables siguen");
  assert.match(xmlHoja, /<c r="C3" s="3"\/>/, "la referencia queda vacía, con su estilo");
  assert.match(xmlHoja, /<c r="E4" s="3" t="s">/, "una casilla nueva toma el estilo de su columna");
  assert.doesNotMatch(xmlHoja, /<f>/, "la fórmula queda como su valor");
  assert.match(xmlHoja, /<row r="2" spans="1:6">/, "el encabezado sale tal cual");
  assert.match(xmlHoja, /<row r="3"><c r="A3"/, "las filas movidas no dicen entre qué columnas tienen casillas");
  const sst = libro.leer("xl/sharedStrings.xml");
  const unicos = (sst.match(/<si>/g) || []).length;
  assert.match(sst, new RegExp('uniqueCount="' + unicos + '"'));
  assert.equal(libro.compartidos.includes("TOMA DOBLE POLO A TIERRA"), true);
});

test("llenar: lo que ya está en Siigo no se repite y lo que alguien cambió allá no se pisa", async () => {
  const guardados = [
    correccion("0101002", { nombre: "CABLE ROJO 12" }, { nombre: "cable rojo 12" }),                 // la plantilla ya lo trae así
    correccion("0101003", { nombre: "BREAKER 1X20A" }, { nombre: "BREAKER ENCHUFABLE 1X20A" }),       // en Siigo dice otra cosa
    correccion("0101004", { barras: "7709990000038", marca: "DEXSON" }, { barras: "", marca: "" })    // la marca ya estaba
  ];
  const { preparado } = await llenada(guardados);
  assert.equal(preparado.yaEstaban, 2);
  igual(preparado.distintos.map((d) => [d.codigo, d.dato, d.actual]), [["0101003", "nombre", "Breaker 1x20A"]]);
  igual(preparado.filas.map((f) => f.codigo), ["0101004"]);
});

test("llenar: de a 500 por archivo (aquí de a 2), y la prueba con pocos", async () => {
  const guardados = ["0101001", "0101002", "0101003", "0101004"].map((codigo, k) =>
    correccion(codigo, { barras: "77000" + k }, { barras: codigo === "0101002" ? "7701" : "" }));
  const { archivos } = await llenada(guardados, { maximo: 2 });
  igual(archivos.map((a) => [a.desde, a.hasta, a.cuantos]), [[1, 2, 2], [3, 4, 2]]);
  const segundo = App.xlsx.leerHoja(await App.xlsx.abrir(archivos[1].bytes), "xl/worksheets/sheet1.xml");
  igual(segundo.filas.slice(2).map((f) => [f.numero, f.celdas[0].texto, f.celdas.find((c) => c.columna === 5).texto]), [[3, "101003", "770002"], [4, "0101004", "770003"]]);
  const { archivos: prueba } = await llenada(guardados, { solo: 3, maximo: 2 });
  igual(prueba.map((a) => a.cuantos), [2, 1]);
});

test("llenar: sin columna para un dato, avisa; con prefijos en el XML y sin textos compartidos, también sirve", async () => {
  const guardados = [correccion("0101001", { nombre: "TOMA DOBLE", referencia: "" }, { nombre: "toma doble  polo a tierra", referencia: "SCHNEIDER" })];
  const sinMarca = await llenada([correccion("0101001", { marca: "SCHNEIDER" }, { marca: "" })], {}, { filas: [["0101001", "toma", "SCHNEIDER", "", "", "TOMAS"]] });
  assert.equal(sinMarca.preparado.filas.length, 1); // esta plantilla sí trae Marca
  const { archivos } = await llenada(guardados, {}, { prefijo: "x:", sinCompartidos: true });
  const libro = await App.xlsx.abrir(archivos[0].bytes);
  const xmlHoja = libro.leer("xl/worksheets/sheet1.xml");
  assert.match(xmlHoja, /<x:c r="B3" s="3" t="inlineStr"><x:is><x:t xml:space="preserve">TOMA DOBLE<\/x:t><\/x:is><\/x:c>/);
  assert.match(xmlHoja, /<x:c r="C3" s="3"\/>/);
  const hoja = App.xlsx.leerHoja(libro, "xl/worksheets/sheet1.xml");
  igual(hoja.filas.map((f) => f.numero), [1, 2, 3]);
});

test("llenar: una plantilla sin productos se llena con la copia de Siigo y lo corregido", async () => {
  const guardados = [correccion("0101002", { referencia: "THW-12R" }, { referencia: "THW12R" }), correccion("9999999", { nombre: "X" }, { nombre: "Y" })];
  const { preparado, archivos } = await llenada(guardados, {}, { filas: [] });
  assert.equal(preparado.vacia, true);
  igual(preparado.faltan.map((g) => g.codigo), ["9999999"]); // no está en la copia de Siigo
  const hoja = App.xlsx.leerHoja(await App.xlsx.abrir(archivos[0].bytes), "xl/worksheets/sheet1.xml");
  igual(hoja.filas[2].celdas.map((c) => c.texto), ["0101002", "CABLE ROJO 12", "THW-12R", "CENTELSA", "7701"]);
});

test("textos con signos y caracteres especiales se escriben y se leen igual", async () => {
  const nombre = 'CINTA 3M "SUPER 33+" <NEGRA> & AZUL _x000D_ Ñ';
  const { archivos } = await llenada([correccion("0101002", { nombre }, { nombre: "CABLE ROJO 12" })]);
  const libro = await App.xlsx.abrir(archivos[0].bytes);
  const hoja = App.xlsx.leerHoja(libro, "xl/worksheets/sheet1.xml");
  assert.equal(hoja.filas[2].celdas[1].texto, nombre);
});

/* ---------- Correcciones ---------- */

test("correcciones: se limpian, se validan y solo se guarda lo que cambia", () => {
  const { limpiar, validar, registro } = App.correcciones;
  assert.equal(limpiar("nombre", "  toma   doble\tpolo "), "TOMA DOBLE POLO");
  assert.equal(limpiar("marca", "schneider"), "SCHNEIDER");
  assert.equal(limpiar("referencia", " thw 12r "), "thw 12r"); // la referencia se deja como se escribió
  assert.equal(limpiar("barras", " 770 1234 "), "7701234");
  assert.equal(validar("nombre", ""), "El nombre no puede quedar vacío");
  assert.match(validar("marca", "M".repeat(51)), /hasta 50/);
  assert.equal(validar("referencia", ""), "");
  igual(registro({ codigo: "1", nombre: "CABLE ROJO", referencia: "SCHNEIDER" }, { nombre: "cable  rojo ", referencia: "SCHNEIDER" }, "t"), null);
  const producto = { codigo: "1", nombre: "cable rojo", referencia: "SCHNEIDER", marca: "", barras: "" };
  igual(registro(producto, { nombre: "cable rojo" }, "t").valores, { nombre: "CABLE ROJO" }); // el nombre siempre va en mayúsculas
  igual(registro(producto, { nombre: "Cable rojo", referencia: "", marca: "schneider", barras: "" }, "t"), {
    codigo: "1", valores: { nombre: "CABLE ROJO", referencia: "", marca: "SCHNEIDER" },
    antes: { nombre: "cable rojo", referencia: "SCHNEIDER", marca: "", barras: "" }, saltados: [], cuando: "t"
  });
});

test("correcciones: «Dejar como está» es por lista y se vence si el dato cambia en Siigo", () => {
  const { registro, saltar, estado, porRevisar } = App.correcciones;
  const producto = { codigo: "1", nombre: "cable rojo", referencia: "SCHNEIDER", marca: "", barras: "" };
  const propuesta = { nombre: "CABLE ROJO", referencia: "", marca: "SCHNEIDER" };
  const nombreGuardado = registro(producto, { nombre: "CABLE ROJO" }, "t");
  assert.equal(porRevisar("nombres", propuesta, nombreGuardado, producto), false, "ya se decidió el nombre");
  assert.equal(porRevisar("referencias", propuesta, nombreGuardado, producto), true, "la marca sigue por revisar");
  const conSalto = saltar(producto, "referencias", "t", nombreGuardado);
  igual([conSalto.valores, conSalto.saltados], [{ nombre: "CABLE ROJO" }, ["referencias"]]);
  assert.equal(porRevisar("referencias", propuesta, conSalto, producto), false);
  // Alguien cambió la referencia en Siigo: el «Dejar como está» ya no aplica.
  const cambiado = { ...producto, referencia: "LUMEK" };
  assert.equal(estado(conSalto, cambiado).saltados.length, 0);
  assert.equal(porRevisar("referencias", propuesta, conSalto, cambiado), true);
  // Guardar otra vez conserva el «Dejar como está».
  igual(registro(producto, { nombre: "CABLE ROJO 12" }, "t", conSalto).saltados, ["referencias"]);
  assert.equal(registro(producto, { nombre: "cable rojo" }, "t", null).valores.nombre, "CABLE ROJO");
  assert.equal(registro({ ...producto, nombre: "CABLE ROJO" }, { nombre: "CABLE ROJO" }, "t", conSalto).saltados[0], "referencias");
});

test("correcciones: cómo va cada una frente a la copia de Siigo", () => {
  const { estado, repasar, recortar, saltar } = App.correcciones;
  const guardada = correccion("0101001", { nombre: "TOMA DOBLE", marca: "SCHNEIDER" }, { nombre: "toma doble", marca: "" });
  const como = (producto) => estado(guardada, producto);
  igual(como({ nombre: "toma doble", marca: "" }).pendiente, { nombre: "TOMA DOBLE", marca: "SCHNEIDER" });
  igual(como({ nombre: "toma  doble ", marca: "" }).pendiente, { nombre: "TOMA DOBLE", marca: "SCHNEIDER" }); // espacios de más: sigue igual
  const mitad = como({ nombre: "TOMA DOBLE", marca: "" });
  igual([mitad.hechos, mitad.pendiente], [["nombre"], { marca: "SCHNEIDER" }]);
  igual(recortar(guardada, mitad).valores, { marca: "SCHNEIDER" });
  igual(como({ nombre: "TOMACORRIENTE DOBLE", marca: "" }).cambiados, ["nombre"]);
  assert.equal(como(undefined).falta, true);

  const copia = catalogo();
  const pendiente = correccion("0101001", { nombre: "TOMA" }, { nombre: "toma doble  polo a tierra" });
  const hecha = correccion("0101002", { nombre: "CABLE ROJO 12" }, { nombre: "cable rojo 12" });
  const pisada = correccion("0101003", { marca: "X" }, { marca: "Y" });
  const ausente = correccion("7777777", { nombre: "NO ESTÁ" }, { nombre: "no está" });
  const saltoVigente = saltar(App.catalogo.porCodigo(copia, "0101004"), "nombres", "t");
  const saltoVencido = saltar({ codigo: "0101004", nombre: "otro nombre", referencia: "DEXSON", marca: "DEXSON" }, "nombres", "t");
  saltoVencido.codigo = "0101002";
  const resultado = repasar(copia, [pendiente, hecha, pisada, ausente, saltoVigente, saltoVencido]);
  assert.equal(resultado.hechos, 1);
  igual(resultado.cambios.map(([antes, despues]) => [antes.codigo, despues]), [["0101002", null], ["0101002", null]]);
});

test("revisar datos propone qué corregir: nombre en mayúsculas y la marca fuera de la referencia", () => {
  const columnas = ["codigo", "nombre", "referencia", "barras", "marca", "activo"].map((clave) => ({ clave, titulo: clave }));
  const copia = App.catalogo.armar({ columnas, filas: [
    ["1", "cable rojo", "SCHNEIDER", "", "", "Sí"],
    ["2", "BREAKER 20A", "SCHNEIDER", "", "LEVITON", "Sí"],
    ["3", "BREAKER 30A", "schneider", "", "", "Sí"],
    ["4", "TOMA", "N/A", "", "", "Sí"], ["5", "TOMA 2", "N/A", "", "", "Sí"], ["6", "TOMA 3", "n/a", "", "", "Sí"]
  ] });
  const r = App.revision.de(copia);
  assert.equal(App.revision.de(copia), r, "la misma copia no se revisa dos veces");
  const cambios = (codigo) => r.productos.find((f) => f.producto.codigo === codigo).cambios;
  igual(cambios("1"), { referencia: "", marca: "SCHNEIDER", nombre: "CABLE ROJO" });
  igual(cambios("2"), { referencia: "" });                    // ya tiene marca: solo se vacía la referencia
  igual(cambios("3"), { referencia: "", marca: "SCHNEIDER" });
  igual(cambios("4"), { referencia: "" });                    // «N/A» no es una marca
});

test("la lista de cambios en CSV", () => {
  const texto = App.csv.cambios([{ codigo: "1", producto: "cable rojo", dato: "Nombre", antes: "cable rojo", despues: "CABLE ROJO", como: "Por pasar a Siigo", cuando: "" }]);
  const lineas = texto.split("\r\n");
  assert.equal(lineas[0], '﻿"Código Siigo";"Producto en Siigo";"Qué cambia";"En Siigo";"Corregido";"Cómo va";"Guardado"');
  assert.equal(lineas[1], '"1";"cable rojo";"Nombre";"cable rojo";"CABLE ROJO";"Por pasar a Siigo";""');
});
