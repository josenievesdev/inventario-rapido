/* Reglas sin pantalla. Ejecutar desde la carpeta del proyecto: node --test */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const raiz = path.join(__dirname, "..");
const contexto = vm.createContext({ console, Intl, URL });
["configuracion/columnas", "configuracion/ajustes", "nucleo/eventos", "nucleo/textos", "nucleo/numeros", "nucleo/productos",
  "nucleo/consultas", "nucleo/fusion", "nucleo/csv", "nucleo/catalogo", "nucleo/precios", "nucleo/cuenta", "nucleo/lecturas", "nucleo/revision", "google/conexion"].forEach((archivo) => {
  vm.runInContext(fs.readFileSync(path.join(raiz, "js", archivo + ".js"), "utf8"), contexto, { filename: archivo });
});
const App = vm.runInContext("App", contexto);
const igual = (a, b) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b);
const vacias = () => Object.fromEntries(App.columnas.map(({ clave, tipo }) => [clave, tipo === "texto" ? "" : null]));
const producto = (datos) => ({
  ...vacias(), id: "producto-1", codigo: "0000", nombre: "Café", sku: "", precioCompra: null, precioVenta: null, stock: 1,
  registrado: "", actualizado: "", version: 1, estado: "subido", cambios: [], motivo: "", ...datos
});

test("los números se leen como se escriben en Colombia", () => {
  const casos = { "1500": 1500, "1.500": 1500, "1,500": 1500, "1.500.000": 1500000, "1.500,50": 1500.5, "1,500.50": 1500.5,
    "12,5": 12.5, "12.5": 12.5, "0": 0, "007": 7, "$ 2.300": 2300, "1 500": 1500, "0,75": 0.75, "12,": 12, "12.345": 12345 };
  Object.entries(casos).forEach(([texto, numero]) => assert.equal(App.numeros.leer(texto), numero, texto));
  ["", "  ", "$"].forEach((texto) => assert.equal(App.numeros.leer(texto), null));
  ["abc", "-5", "1.2.3", "1,,5", "1e5", ".", "12a", "1.50.000"].forEach((texto) => assert.ok(Number.isNaN(App.numeros.leer(texto)), texto));
});

test("lo que se muestra se vuelve a leer igual", () => {
  [0, 7, 999, 1500, 12.5, 1500.5, 1234567.89, 9999999].forEach((n) => assert.equal(App.numeros.leer(App.numeros.mostrar(n)), n));
});

test("una fila se valida completa", () => {
  const nada = () => undefined;
  const buena = App.productos.revisarFila({ nombre: "  Café   molido ", sku: "0012", precioCompra: "1.500", precioVenta: "", stock: "0" }, nada);
  igual(buena, { valores: { ...vacias(), nombre: "Café molido", sku: "0012", precioCompra: 1500, precioVenta: null, stock: 0 }, errores: [] });
  const mala = App.productos.revisarFila({ nombre: "", sku: "=A1", precioCompra: "x", precioVenta: "7701234567890", stock: "" }, nada);
  igual(mala.errores.map((e) => e.clave), ["nombre", "sku", "precioCompra", "precioVenta", "stock"]);
  // Lo contado acepta decimales: el cable y el alambre se cuentan por metros.
  const metros = App.productos.revisarFila({ nombre: "a", sku: "", precioCompra: "", precioVenta: "", stock: "28,5" }, nada);
  igual([metros.errores, metros.valores.stock], [[], 28.5]);
  igual(App.productos.revisarFila({ nombre: "a", sku: "", precioCompra: "", precioVenta: "", stock: "unos 5" }, nada).errores.map((e) => e.clave), ["stock"]);
  igual(App.productos.revisarFila({ nombre: "a", sku: "", precioCompra: "", precioVenta: "", stock: "7701234567890" }, nada).errores.map((e) => e.clave), ["stock"]);
});

test("códigos con ceros", () => {
  assert.equal(App.productos.formatoCodigo(0), "0000");
  assert.equal(App.productos.formatoCodigo(12), "0012");
  assert.equal(App.productos.formatoCodigo(12345), "12345");
});

test("buscar, filtrar, ordenar y resumir", () => {
  const lista = [
    producto({ id: "a", codigo: "0000", siigo: "7318", nombre: "Café molido 500", sku: "770", stock: 3, precioCompra: 1000 }),
    producto({ id: "b", codigo: "0010", nombre: "Azúcar", stock: 0, precioCompra: 500 }),
    producto({ id: "c", codigo: "0002", nombre: "Sal", stock: 2 })
  ];
  const ids = (texto, filtro) => App.consultas.filtrar(lista, { texto, filtro }).map((p) => p.id).join("");
  assert.equal(ids("CAFE 500", "todos"), "a");
  assert.equal(ids("0010", "todos"), "b");
  assert.equal(ids("770", "todos"), "a");
  assert.equal(ids("7318", "todos"), "a");
  assert.equal(ids("", "conStock"), "ac");
  assert.equal(ids("", "sinStock"), "b");
  igual(App.consultas.ordenar([...lista]).map((p) => p.codigo), ["0010", "0002", "0000"]);
  igual(App.consultas.resumir(lista), { productos: 3, unidades: 5, valor: 3000, sinStock: 1, conStock: 2, sinPrecio: 1 });
});

test("tras subir: confirmado, editado mientras subía, rechazado y borrado en otro equipo", () => {
  const enviado = producto({ estado: "pendiente", cambios: null, version: 2 });
  igual(App.fusion.trasSubir(enviado, enviado, { ok: true, codigo: "0007" }).producto, { ...enviado, codigo: "0007", estado: "subido", cambios: [], motivo: "" });
  const editado = { ...enviado, version: 3, stock: 9 };
  const salida = App.fusion.trasSubir(editado, enviado, { ok: true, codigo: "0000" }).producto;
  assert.equal(salida.estado, "pendiente");
  igual(salida.cambios, ["stock"]);
  assert.equal(App.fusion.trasSubir(enviado, enviado, { ok: false, error: "x" }).producto.estado, "error");
  assert.equal(App.fusion.trasSubir(enviado, enviado, { ok: false, borrado: true }).quitar, true);
});

test("tras leer: aquí gana solo la casilla editada; lo demás viene de la hoja", () => {
  const remoto = { id: "producto-1", codigo: "0000", nombre: "Café de la hoja", sku: "1", precioCompra: 10, precioVenta: null, stock: 5, registrado: "", actualizado: "" };
  const leer = (local, extra) => App.fusion.trasLeer(new Map([[local.id, local]]), { productos: [remoto], borrados: [], problemas: [], ...extra }, new Set());
  const mezcla = leer(producto({ estado: "pendiente", cambios: ["stock"], stock: 99 })).poner[0];
  assert.equal(mezcla.nombre, "Café de la hoja");
  assert.equal(mezcla.stock, 99);
  assert.equal(mezcla.estado, "pendiente");
  assert.equal(leer(producto({ stock: 1 })).poner[0].stock, 5);
  assert.equal(leer(producto({ ...remoto, estado: "subido" })).poner.length, 0);
});

test("tras leer: lo que falta en la hoja se pregunta, lo borrado se quita y lo pendiente se conserva", () => {
  const leer = (local, extra) => App.fusion.trasLeer(new Map([[local.id, local]]), { productos: [], borrados: [], problemas: [], ...extra }, new Set());
  assert.equal(leer(producto()).poner[0].estado, "ausente");
  igual(leer(producto(), { borrados: ["producto-1"] }), { poner: [], quitar: ["producto-1"], vaciadas: [] });
  igual(leer(producto(), { problemas: [{ id: "producto-1" }] }), { poner: [], quitar: [], vaciadas: [] });
  igual(leer(producto({ estado: "pendiente", cambios: null })), { poner: [], quitar: [], vaciadas: [] });
});

test("tras leer: un borrado que aún no sube no reaparece", () => {
  const remoto = { id: "producto-1", codigo: "0000", nombre: "Café", sku: "", stock: 1 };
  igual(App.fusion.trasLeer(new Map(), { productos: [remoto], borrados: [], problemas: [] }, new Set(["producto-1"])), { poner: [], quitar: [], vaciadas: [] });
});

test("tras leer: una columna que llega toda vacía no borra lo de aquí, se pregunta", () => {
  const remoto = (n, datos) => ({ id: "producto-" + n, codigo: "000" + n, nombre: "P" + n, sku: "", precioCompra: null, precioVenta: null, stock: 1, registrado: "", actualizado: "", ...datos });
  const local = (n, datos) => [remoto(n).id, producto({ ...remoto(n), ...datos })];
  const leer = (locales, productos) => App.fusion.trasLeer(new Map(locales), { productos, borrados: [], problemas: [] }, new Set());

  const vacia = leer([local(1, { sku: "0011" }), local(2, { sku: "0022" })], [remoto(1), remoto(2)]);
  igual(vacia.vaciadas, [{ clave: "sku", titulo: "SKU", ids: ["producto-1", "producto-2"] }]);
  igual(vacia.poner, []);
  const mezcla = leer([local(1, { sku: "0011", precioCompra: 5 })], [remoto(1, { nombre: "Nombre nuevo" })]);
  igual(mezcla.vaciadas.map((v) => v.clave), ["sku", "precioCompra"]);
  assert.equal(mezcla.poner[0].nombre + mezcla.poner[0].sku + mezcla.poner[0].precioCompra, "Nombre nuevo00115"); // lo demás sí se actualiza

  const numeros = [1, 2, 3, 4, 5];
  const casiToda = leer(numeros.map((n) => local(n, { sku: "00" + n })), numeros.map((n) => remoto(n, n > 3 ? { sku: "nuevo" + n } : {})));
  igual(casiToda.vaciadas[0].ids, ["producto-1", "producto-2", "producto-3"]); // aunque otras filas sí traigan dato
  igual(casiToda.poner.map((p) => p.sku), ["nuevo4", "nuevo5"]);

  const parcial = leer([local(1, { sku: "0011" }), local(2, { sku: "0022" })], [remoto(1), remoto(2, { sku: "0022" })]);
  igual(parcial.vaciadas, []); // borrar un dato suelto en la hoja es una corrección normal
  assert.equal(parcial.poner[0].sku, "");
  igual(leer([local(1, { sku: "0011", estado: "pendiente", cambios: ["sku"] })], [remoto(1)]).vaciadas, []); // aún no se ha subido
  igual(leer([], [remoto(1), remoto(2)]).vaciadas, []); // equipo nuevo
  igual(leer([local(1, { sku: "0011" })], []).vaciadas, []); // hoja vacía: se pregunta de otra forma
});

test("el CSV tiene una columna por dato y conserva los ceros", () => {
  const csv = App.csv.crear([producto({ codigo: "0001", nombre: 'Tubo 1/2"; negro', sku: "0077", precioCompra: 1500.5, stock: 0 })]);
  assert.equal(csv.charCodeAt(0), 0xFEFF); // para que Excel reconozca las tildes
  const [titulos, fila] = csv.slice(1).split("\r\n").map((linea) => linea.split(/;(?=(?:[^"]*"[^"]*")*[^"]*$)/));
  assert.equal(titulos.length, App.columnas.length + 3);
  assert.equal(fila.length, titulos.length);
  const valor = (titulo) => fila[titulos.indexOf('"' + titulo + '"')];
  assert.deepEqual(["Código", "Producto", "SKU", "Precio compra", "Precio venta", "Stock contado"].map(valor),
    ['"0001"', '"Tubo 1/2""; negro"', '"0077"', "1500,5", "", "0"]);
});

test("el catálogo de Siigo se arma con lo que entrega la hoja", () => {
  const catalogo = App.catalogo.armar({
    fecha: "2026-12-01T15:00:00.000Z", enlace: "https://docs.google.com/spreadsheets/d/x/edit#gid=7",
    columnas: [
      { clave: "codigo", titulo: "Código" }, { clave: "nombre", titulo: "Producto" }, { clave: "referencia", titulo: "Referencia" },
      { clave: "disponible", titulo: "Disponible" }, { clave: "bodega:9", titulo: "Bodega CR 9", nombre: "CR 9" },
      { clave: "bodega:10", titulo: "Bodega CR 11", nombre: "CR 11" }, { clave: "precio:COP|1", titulo: "Precio de venta 1" },
      { clave: "algo:nuevo", titulo: "Columna que esta versión no conoce" }, { clave: "activo", titulo: "Activo" }
    ],
    filas: [["0101543", "TOMA DOBLE GFCI 15A", "ETI138", 10, 10, null, 60000, "x", "Sí"], ["0101544", "MALLA", "", null, null, null, null, "", "No"]]
  });
  assert.equal(catalogo.fecha + " " + catalogo.enlace, "2026-12-01T15:00:00.000Z https://docs.google.com/spreadsheets/d/x/edit#gid=7");
  igual(catalogo.bodegas.map((bodega) => bodega.nombre), ["CR 9", "CR 11"]);
  igual(catalogo.listas.map((lista) => lista.nombre), ["Precio de venta 1"]);
  const [toma, malla] = catalogo.productos;
  igual([toma.codigo, toma.disponible, toma.bodegas, toma.precios, toma.activo], ["0101543", 10, [10, null], [60000], "Sí"]);
  igual([malla.disponible, malla.bodegas, malla.precios, malla.barras], [null, [null, null], [null], ""]); // sin dato: vacío, no cero
  assert.ok(!Object.keys(toma).some((clave) => clave.includes("nuevo")));
  igual(App.catalogo.armar(null).productos, []);
});

test("lo contado se compara con el stock de Siigo: diferencia = contado − Siigo", () => {
  const columnas = ["codigo", "nombre", "disponible"].map((clave) => ({ clave, titulo: clave }));
  const catalogo = App.catalogo.armar({ columnas, filas: [["0101543", "ALAMBRE 12 NEGRO", 28.5], ["0101544", "SIN DATO", null]] });
  const ver = (codigo, contado) => {
    const r = App.catalogo.frenteASiigo(catalogo, codigo, contado);
    return [r.tipo, r.siigo, r.diferencia];
  };
  igual(ver("0101543", 30), ["distinto", 28.5, 1.5]);
  igual(ver("0101543", 27.3), ["distinto", 28.5, -1.2]); // sin errores de decimales
  igual(ver("0101543", 28.5), ["igual", 28.5, 0]);
  igual(ver("0101543", null), ["sin-conteo", 28.5, null]);
  igual(ver(" 0101543 ", 0), ["distinto", 28.5, -28.5]);
  igual(ver("0101544", 3), ["sin-conteo", null, null]);   // Siigo no tiene el dato
  igual(ver("9999999", 3), ["falta", null, null]);        // ese código no está en la copia
  igual(ver("", 3), ["sin", null, null]);
  assert.equal(App.catalogo.porCodigo(catalogo, "0101543").nombre, "ALAMBRE 12 NEGRO");

  // La columna «Diferencia» lo dice en palabras.
  const dicho = (codigo, contado) => App.catalogo.describirDiferencia(App.catalogo.frenteASiigo(catalogo, codigo, contado));
  igual(dicho("0101543", 30), { texto: "Sobran 1,5", tipo: "sobran" });
  igual(dicho("0101543", 25), { texto: "Faltan 3,5", tipo: "faltan" });
  igual(dicho("0101543", 28.5), { texto: "Cuadra ✓", tipo: "bien" });
  igual(dicho("9999999", 3), { texto: "No está en Siigo", tipo: "fuera" });
  [["0101543", null], ["0101544", 3], ["", 3]].forEach(([codigo, contado]) => igual(dicho(codigo, contado), { texto: "—", tipo: "nada" }));
  const grande = App.catalogo.armar({ columnas, filas: [["1", "CABLE", 0.5]] });
  igual(App.catalogo.describirDiferencia(App.catalogo.frenteASiigo(grande, "1", 1500)).texto, "Sobran 1.499,5");
});

test("las diferencias para el contador: solo lo que no cuadra, sumado por código Siigo", () => {
  const columnas = [{ clave: "codigo", titulo: "Código" }, { clave: "nombre", titulo: "Producto" }, { clave: "referencia", titulo: "Ref" },
    { clave: "disponible", titulo: "Disponible" }, { clave: "bodega:9", titulo: "Bodega CR 9", nombre: "CR 9" }, { clave: "bodega:10", titulo: "Bodega CR 11", nombre: "CR 11" }];
  const catalogo = App.catalogo.armar({ columnas, filas: [
    ["0101543", "ALAMBRE 12 NEGRO", "A12", 28.5, 28, 0.5], ["0101544", "TOMA DOBLE", "T2", 10, 10, 0], ["0101545", "SIN DATO", "", null, null, null]
  ] });
  const contados = [
    producto({ codigo: "0000", nombre: "alambre", siigo: "0101543", stock: 20, precioCompra: 1000 }),
    producto({ codigo: "0001", nombre: "alambre otra vez", siigo: "0101543", stock: 10.5, precioCompra: null }), // en dos filas: se suma
    producto({ codigo: "0002", nombre: "toma", siigo: "0101544", stock: 10 }),                                   // cuadra: no sale
    producto({ codigo: "0003", nombre: "raro", siigo: "9999999", stock: 4 }),
    producto({ codigo: "0004", nombre: "tornillo", siigo: "", sku: "TOR-1", stock: 12, precioCompra: 200 }),
    producto({ codigo: "0005", nombre: "sin dato", siigo: "0101545", stock: 3 }),
    producto({ codigo: "0006", nombre: "toma 2", siigo: "0101546", stock: 1 })
  ];
  const filas = App.catalogo.diferencias(catalogo, contados);
  igual(filas.map((f) => [f.codigo, f.que, f.contado, f.diferencia, f.valor, f.filas]), [
    ["0101543", "Sobran", 30.5, 2, 2000, "0000, 0001"],
    ["0101546", "No está en Siigo", 1, null, null, "0006"],
    ["9999999", "No está en Siigo", 4, null, null, "0003"],
    ["0101545", "Siigo sin cantidad", 3, null, null, "0005"],
    ["", "Sin código Siigo", 12, null, null, "0004"]
  ]);
  igual([filas[0].nombre, filas[0].referencia, filas[0].bodegas, filas[4].nombre, filas[4].referencia], ["ALAMBRE 12 NEGRO", "A12", [28, 0.5], "tornillo", "TOR-1"]);
  const faltan = App.catalogo.diferencias(catalogo, [producto({ codigo: "0000", siigo: "0101543", stock: 25, precioCompra: 1000 })]);
  igual(faltan.map((f) => [f.que, f.diferencia, f.valor]), [["Faltan", -3.5, -3500]]);
  igual(App.catalogo.diferencias(catalogo, [contados[2]]), []);

  const texto = App.csv.diferencias(filas, catalogo.bodegas);
  assert.equal(texto.charCodeAt(0), 0xfeff); // para que Excel lea las tildes
  const lineas = texto.slice(1).split("\r\n");
  assert.equal(lineas[0], '"Código Siigo";"Producto";"Referencia";"CR 9";"CR 11";"En Siigo";"Contado";"Diferencia (contado − Siigo)";"Qué pasa";"Compra";"Valor de la diferencia (a la compra)";"Filas del conteo"');
  assert.equal(lineas[1], '"0101543";"ALAMBRE 12 NEGRO";"A12";28;0,5;28,5;30,5;2;"Sobran";1000;2000;"0000, 0001"');
  assert.equal(lineas[5], '"";"tornillo";"TOR-1";;;;12;;"Sin código Siigo";200;;"0004"');
});

test("precio de venta: compra × IVA × ganancia, cada uno desde la compra", () => {
  igual(App.ajustes.ganancias.map((g) => g.porcentaje), [30, 20]);
  assert.equal(App.ajustes.iva, 19);
  assert.equal(App.precios.conGanancia(10000, 30), 15470); // 10.000 × 1,19 × 1,30
  assert.equal(App.precios.conGanancia(10000, 20), 14280); // desde la compra, no sobre el de 30 %
  assert.equal(App.precios.conGanancia(2537, 30), 3925);   // en pesos enteros
  assert.equal(App.precios.conGanancia(null, 30), null);
  const listas = [{ nombre: "Precio de venta 1" }, { nombre: "Precio de venta 2" }];
  igual(App.precios.deVenta(10000, [15500, 13000], listas), [
    { porcentaje: 30, calculado: 15470, siigo: 15500, lista: "Precio de venta 1", cuadra: true },   // redondeado en Siigo: es el mismo
    { porcentaje: 20, calculado: 14280, siigo: 13000, lista: "Precio de venta 2", cuadra: false }
  ]);
  igual(App.precios.deVenta(null, [15500], listas.slice(0, 1)).map((p) => [p.calculado, p.siigo, p.lista, p.cuadra]),
    [[null, 15500, "Precio de venta 1", null], [null, null, "Precio 2", null]]);
});

test("el teclado de la pantalla táctil marca como una caja y suma montones", () => {
  const { empezar, pulsar, total, mostrar, sumando } = App.cuenta;
  const marcar = (teclas, inicio = empezar(null), opciones) => teclas.reduce((estado, tecla) => pulsar(estado, tecla, opciones), inicio);
  const ver = (estado) => [mostrar(estado), total(estado)];

  igual(ver(empezar(null)), ["", null]);
  igual(ver(marcar(["2", "8", ",", "5"])), ["28,5", 28.5]);
  igual(ver(marcar(["1", "5", "0", "0"])), ["1.500", 1500]);                    // con puntos de mil, como se lee
  igual(ver(marcar(["0", "0", "7"])), ["7", 7]);                                 // sin ceros a la izquierda
  igual(ver(marcar([",", "5"])), ["0,5", 0.5]);                                  // la coma sola es «0,»
  igual(ver(marcar(["1", ",", "2", "5", "9", ",", "3"])), ["1,25", 1.25]);       // dos decimales y una sola coma
  igual(ver(marcar(["9", "9", "9", "9", "9", "9", "9", "9"])), ["9.999.999", 9999999]); // no caben más cifras que el máximo
  igual(ver(marcar(["1", "2", "3", "4", "5", "6", "7", "8", "9"], empezar(null), { enteros: 9 })), ["123.456.789", 123456789]);
  igual(ver(marcar(["5", ","], empezar(null), { decimales: 0 })), ["5", 5]);

  // Montones: 20 + 8 + 3,5
  const montones = marcar(["2", "0", "+", "8", "+", "3", ",", "5"]);
  igual([...ver(montones), sumando(montones)], ["20 + 8 + 3,5", 31.5, true]);
  igual(ver(marcar(["+", "+", "4"])), ["4", 4]);                                 // «+» sin nada antes no hace nada
  igual(ver(marcar(["2", "+", "+"])), ["2 + ", 2]);                              // ni dos seguidos
  igual(ver(marcar(["0", ",", "1", "+", "0", ",", "2"])), ["0,1 + 0,2", 0.3]);   // sin errores de decimales

  // Borrar y limpiar
  igual(ver(marcar(["2", "0", "+", "8", "borrar"])), ["20 + ", 20]);
  igual(ver(marcar(["2", "0", "+", "8", "borrar", "borrar"])), ["20", 20]);      // el montón vacío se va
  igual(ver(marcar(["borrar"])), ["", null]);
  igual(ver(marcar(["2", "0", "+", "8", "limpiar"])), ["", null]);

  // Con lo que ya estaba contado: la primera cifra lo reemplaza; «+» le suma; borrar lo corrige
  igual(ver(empezar(28.5)), ["28,5", 28.5]);
  igual(ver(marcar(["3"], empezar(28.5))), ["3", 3]);
  igual(ver(marcar([","], empezar(30))), ["0,", 0]);
  igual(ver(marcar(["+", "5"], empezar(30))), ["30 + 5", 35]);
  igual(ver(marcar(["borrar"], empezar(30))), ["3", 3]);
  igual(ver(empezar(0)), ["0", 0]);
  igual(ver(marcar(["5"], empezar(0))), ["5", 5]);
  [null, undefined, NaN, -2, "8"].forEach((malo) => igual(ver(empezar(malo)), ["", null]));
  const quieto = empezar(12);
  assert.equal(pulsar(quieto, "x"), quieto);                                     // una tecla que no es del teclado no cambia nada
});

test("en Siigo se encuentra por nombre, código, referencia de la caja o código de barras", () => {
  const columnas = ["codigo", "nombre", "referencia", "barras", "activo", "disponible", "grupo"].map((clave) => ({ clave, titulo: clave }));
  const fila = (codigo, nombre, referencia, otros = {}) =>
    [codigo, nombre, referencia, otros.barras || "", otros.activo || "Sí", otros.disponible ?? 1, otros.grupo || ""];
  const catalogo = App.catalogo.armar({ columnas, filas: [
    fila("0101538", "CINTA AISLANTE", "3M-1700", { grupo: "5. Tomas e interruptores" }),
    fila("0101539", "TOMA DOBLE AGOTADA", "OLD-2", { disponible: 0 }),
    fila("0101540", "CÁMARA DE INSPECCIÓN", "CAM-01"),
    fila("0101541", "TOMA DOBLE VIEJA", "OLD-1", { activo: "No" }),
    fila("0101542", "INTERRUPTOR DOBLE", "ETI113", { barras: "7701234567890" }),
    fila("0101543", "TOMA DOBLE GFCI 15A", "ETI138"),
    fila("0101544", "TOMA SENCILLA", "ETI1380")
  ] });
  const codigos = (texto, limite) => [...App.catalogo.buscar(catalogo, texto, limite).productos].map((producto) => producto.codigo);
  assert.deepEqual(codigos("ETI138"), ["0101543", "0101544"]);   // la referencia exacta primero, luego la que empieza igual
  assert.deepEqual(codigos("eti-138"), ["0101543", "0101544"]);  // con guion, espacio o minúsculas es la misma
  assert.deepEqual(codigos("Eti 138"), ["0101543", "0101544"]);
  assert.deepEqual(codigos("3m1700"), ["0101538"]);
  assert.deepEqual(codigos("7701234567890"), ["0101542"]);
  assert.deepEqual(codigos("0101543"), ["0101543"]);
  assert.deepEqual(codigos("1543"), ["0101543"]);                // un pedazo del código
  assert.deepEqual(codigos("camara inspeccion"), ["0101540"]);   // sin tildes
  assert.deepEqual(codigos("gfci"), ["0101543"]);
  // El nombre que empieza así va antes; a igual coincidencia, activos con existencias, activos en cero e inactivos.
  assert.deepEqual(codigos("toma"), ["0101543", "0101544", "0101539", "0101541", "0101538"]);
  assert.deepEqual(codigos("doble toma"), ["0101543", "0101539", "0101541"]); // en cualquier orden
  assert.deepEqual(codigos("toma interruptor"), ["0101538"]);    // también por el grupo
  const { total, productos } = App.catalogo.buscar(catalogo, "toma", 2);
  assert.equal(total + "/" + productos.length, "5/2");
  // Sin texto se ve todo, en el orden de la hoja.
  assert.deepEqual(codigos("   "), ["0101538", "0101539", "0101540", "0101541", "0101542", "0101543", "0101544"]);
  assert.equal(App.catalogo.buscar(catalogo, "", 3).total + "/" + App.catalogo.buscar(catalogo, "", 3).productos.length, "7/3");
  assert.equal(App.catalogo.buscar(null, "toma").total, 0);
  assert.equal(App.catalogo.buscar(catalogo, "nada parecido").total, 0);
});

test("lo que lee la cámara o el lector se busca exacto: código de barras, código o referencia", () => {
  const columnas = ["codigo", "nombre", "referencia", "barras", "activo"].map((clave) => ({ clave, titulo: clave }));
  const catalogo = App.catalogo.armar({ columnas, filas: [
    ["0101542", "INTERRUPTOR DOBLE", "ETI113", "7701234567897", "Sí"],
    ["0101543", "TOMA DOBLE GFCI 15A", "ETI138", "", "Sí"],
    ["0101544", "TOMA SENCILLA", "ETI1380", "0012345678905", "Sí"],    // un UPC-A guardado como EAN-13
    ["0101545", "BREAKER 1X20A VIEJO", "BRK-20", "7709998887776", "No"],
    ["0101546", "BREAKER 1X20A", "BRK-20B", "7709998887776", "Sí"]     // dos productos con el mismo código
  ] });
  const codigos = (texto) => [...App.catalogo.porLectura(catalogo, texto)].map((producto) => producto.codigo);
  assert.deepEqual(codigos("7701234567897"), ["0101542"]);
  assert.deepEqual(codigos("0101543"), ["0101543"]);          // la etiqueta con el código de Siigo
  assert.deepEqual(codigos("eti-138"), ["0101543"]);          // la referencia, como la escriba la caja
  assert.deepEqual(codigos("ETI13"), []);                     // exacto: un pedazo no sirve
  assert.deepEqual(codigos("012345678905"), ["0101544"]);     // el mismo UPC-A en 12 cifras
  assert.deepEqual(codigos("7709998887776"), ["0101546", "0101545"]); // los dos, el activo primero
  assert.deepEqual(codigos(""), []);
  assert.equal(App.catalogo.porLectura(null, "7701234567897").length, 0);
  assert.equal(App.catalogo.conBarras(catalogo), 4);
  assert.equal(App.catalogo.conBarras(null), 0);
});

test("la cámara: un código con dígito de control vale a la primera y no se repite mientras siga enfrente", () => {
  const lecturas = App.lecturas.crear({ repetirTras: 1200, veces: 2 });
  const ean = (texto) => ({ texto, formato: "EAN13" });
  igual(lecturas.ver([], 0), []);
  igual(lecturas.ver([ean("7701234567897")], 100), ["7701234567897"]);
  igual(lecturas.ver([ean("7701234567897")], 200), []);       // el mismo producto sigue frente a la cámara
  igual(lecturas.ver([ean("7701234567897")], 1300), []);
  igual(lecturas.ver([], 2000), []);
  igual(lecturas.ver([ean("7701234567897")], 2600), ["7701234567897"]); // salió más de 1,2 s y volvió: otra lectura
  // Otro producto, aunque el anterior siga a la vista
  igual(lecturas.ver([ean("7701234567897"), { texto: " 0101543\n", formato: "code_128" }], 2700), ["0101543"]);
  // Sin dígito de control: dos cuadros seguidos iguales
  igual(lecturas.ver([{ texto: "ABC-1", formato: "Code39" }], 3000), []);
  igual(lecturas.ver([{ texto: "ABC-7", formato: "Code39" }], 3050), []); // leyó distinto: vuelve a empezar
  igual(lecturas.ver([{ texto: "ABC-7", formato: "code_39" }], 3100), ["ABC-7"]);
  igual(lecturas.ver([{ texto: "", formato: "EAN13" }, { texto: "x".repeat(81), formato: "QRCode" }, null], 3200), []);
  // Al reabrir la cámara tras guardar: lo recién contado no se vuelve a abrir mientras siga enfrente
  lecturas.olvidar();
  lecturas.recordar("7701234567897", 5000);
  igual(lecturas.ver([ean("7701234567897")], 5500), []);
  igual(lecturas.ver([ean("7701234567897")], 6600), []);
  lecturas.olvidar();
  igual(lecturas.ver([ean("7701234567897")], 6700), ["7701234567897"]);
  assert.ok(App.lecturas.conControl("upc_a") && App.lecturas.conControl("QRCode") && App.lecturas.conControl("ITF14"));
  assert.ok(!App.lecturas.conControl("itf") && !App.lecturas.conControl("Codabar") && !App.lecturas.conControl(""));
});

test("solo se acepta la URL publicada", () => {
  const buena = "https://script.google.com/macros/s/AKfy_cb-1/exec";
  [buena, buena + "/", "https://script.google.com/a/macros/empresa.com/s/AK/exec"].forEach((url) => assert.equal(App.google.revisarUrl(url), "", url));
  ["", "hola", "http://script.google.com/macros/s/x/exec", "https://script.google.com.malo.com/macros/s/x/exec", "https://script.google.com/home/projects/x/edit",
    "https://script.google.com/macros/s/x/dev", "https://docs.google.com/spreadsheets/d/x/edit", "https://script.google.com/macros/s/x"]
    .forEach((url) => assert.ok(App.google.revisarUrl(url), url));
});

test("solo se abren enlaces a hojas de Google", () => {
  const buena = "https://docs.google.com/spreadsheets/d/1ri8R8XwvWddu52tA_ZNsmW1Ov-x/edit#gid=1405479802";
  assert.equal(App.google.enlaceSeguro(buena), buena);
  [undefined, "", "javascript:alert(1)", "https://malo.com/spreadsheets/d/x/edit", "https://docs.google.com.malo.com/spreadsheets/d/x/edit", buena + "\njavascript:alert(1)"]
    .forEach((texto) => assert.equal(App.google.enlaceSeguro(texto), "", String(texto)));
});

test("la aplicación y el script de Google tienen las mismas columnas y versión", () => {
  const gs = fs.readFileSync(path.join(raiz, "apps-script", "Codigo.gs"), "utf8");
  const { COLUMNAS, VERSION, MAXIMO_POR_ENVIO } = vm.runInNewContext(gs + "\n;({ COLUMNAS, VERSION, MAXIMO_POR_ENVIO })");
  App.columnas.forEach((columna) => {
    const enGoogle = COLUMNAS.find((c) => c.clave === columna.clave);
    assert.ok(enGoogle, columna.clave);
    assert.equal(enGoogle.titulo, columna.enHoja || columna.titulo, columna.clave);
    assert.equal(enGoogle.tipo, columna.tipo, columna.clave);
    assert.equal(Boolean(enGoogle.obligatorio), Boolean(columna.obligatorio), columna.clave);
    if (columna.tipo === "texto") assert.equal(enGoogle.maximo, columna.maximo, columna.clave);
  });
  assert.equal(VERSION, App.ajustes.version);
  assert.ok(App.ajustes.productosPorEnvio <= MAXIMO_POR_ENVIO);
});

test("index.html carga todos los archivos y solo archivos que existen", () => {
  const html = fs.readFileSync(path.join(raiz, "index.html"), "utf8");
  const citados = [...html.matchAll(/(?:src|href)="((?:js|css|img|apps-script)\/[^"]+)"/g)].map((m) => m[1]);
  citados.forEach((archivo) => assert.ok(fs.existsSync(path.join(raiz, archivo)), archivo));
  const enDisco = fs.readdirSync(path.join(raiz, "js"), { recursive: true }).filter((f) => f.endsWith(".js")).map((f) => "js/" + f.replace(/\\/g, "/"));
  // Lo de js/vendor (el lector de la cámara, 1,3 MB) no se carga al abrir: lo pide camara.js la primera vez que se usa.
  const camara = fs.readFileSync(path.join(raiz, "js", "pantalla", "camara.js"), "utf8");
  enDisco.forEach((archivo) => {
    if (archivo.startsWith("js/vendor/")) {
      assert.ok(!citados.includes(archivo), archivo + " no va en index.html");
      assert.ok(camara.includes('"../vendor/' + archivo.slice("js/vendor/".length) + '"'), "camara.js carga " + archivo);
    } else assert.ok(citados.includes(archivo), archivo);
  });
  assert.ok(!/<style|<script>|\sstyle=|\son[a-z]+=/.test(html), "el HTML no lleva CSS ni JS adentro");
});

test("el lector de la cámara viene completo: el .wasm es el que espera su JS y no se pide a internet", () => {
  const carpeta = path.join(raiz, "js", "vendor");
  const js = fs.readFileSync(path.join(carpeta, "zxing-lector.js"), "utf8");
  const base64 = (fs.readFileSync(path.join(carpeta, "zxing-lector-wasm.js"), "utf8").match(/ZXING_LECTOR_WASM = "([A-Za-z0-9+/=]+)"/) || [])[1];
  assert.ok(base64, "zxing-lector-wasm.js trae el .wasm");
  const esperado = (js.match(/ZXING_WASM_SHA256=`([0-9a-f]{64})`/) || [])[1];
  const wasm = Buffer.from(base64, "base64");
  assert.equal(wasm.subarray(0, 4).toString("hex"), "0061736d"); // «\0asm»: es WebAssembly
  assert.equal(require("crypto").createHash("sha256").update(wasm).digest("hex"), esperado);
  assert.ok(fs.existsSync(path.join(carpeta, "LICENCIAS.txt")));
  // Se le entrega el .wasm ya leído (wasmBinary): así no lo busca en jsDelivr, que es lo que hace si no.
  const camara = fs.readFileSync(path.join(raiz, "js", "pantalla", "camara.js"), "utf8");
  assert.match(camara, /wasmBinary/);
  assert.doesNotMatch(camara, /locateFile|jsdelivr|unpkg|cdnjs/);
});

test("cada #id que busca el código existe en index.html", () => {
  const html = fs.readFileSync(path.join(raiz, "index.html"), "utf8");
  const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  const carpeta = path.join(raiz, "js");
  const buscados = fs.readdirSync(carpeta, { recursive: true }).filter((f) => f.endsWith(".js")).flatMap((archivo) => {
    const codigo = fs.readFileSync(path.join(carpeta, archivo), "utf8");
    return [
      ...codigo.matchAll(/\b(?:buscar|querySelector(?:All)?)\(\s*["']#([\w-]+)/g),
      ...codigo.matchAll(/getElementById\(\s*["']([\w-]+)["']/g)
    ].map((m) => [archivo, m[1]]);
  });
  assert.ok(buscados.length > 40, "se encontraron " + buscados.length);
  buscados.forEach(([archivo, id]) => assert.ok(ids.has(id), archivo + " busca #" + id));
});

test("revisar datos: el mismo producto escrito de varias maneras se agrupa", () => {
  const { huella } = App.revision;
  assert.equal(huella("Cable #12 rojo"), huella("CABLE ROJO 12"));
  assert.equal(huella("TUBO DE 1/2 PVC"), huella("tubo pvc 1/2"));
  assert.equal(huella("Bombillo LED 9W"), huella("BOMBILLO  LED 9 W"));
  assert.equal(huella("Alambre 2,5 mm"), huella("ALAMBRE 2.5 MM"));
  assert.notEqual(huella("TUBO 1/2"), huella("TUBO 3/4"));
  assert.notEqual(huella("BREAKER 20A"), huella("BREAKER 30A"));
  assert.notEqual(huella("CABLE 12"), huella("CABLE 1 2")); // 12 no es 1 y 2
  // Plural y maneras de nombrar lo mismo
  assert.equal(huella("TUBOS PVC 1/2"), huella("tubo pvc 1/2"));
  assert.equal(huella("CABLES ROJOS 12"), huella("CABLE ROJO 12"));
  assert.equal(huella("CONECTORES 3/4"), huella("CONECTOR 3/4"));
  assert.equal(huella("UNIONES PVC"), huella("UNION PVC"));
  assert.equal(huella("BOMBILLOS LEDS 9W"), huella("BOMBILLO LED 9W"));
  assert.equal(huella("TOMA DOBLE"), huella("TOMACORRIENTE DOBLE"));
  assert.equal(huella("TOMAS DOBLES"), huella("Toma corriente doble"));
  assert.equal(huella("TOMA-CORRIENTES DOBLE"), huella("tomacorriente doble"));
  assert.equal(huella("CINTA AISLANTE GRIS"), huella("CINTAS AISLANTES GRIS")); // «gris» no pierde la s
  assert.notEqual(huella("TOMA DOBLE"), huella("TOMA SENCILLA"));
  assert.equal(huella("TOMAS DOBLES CON POLO A TIERRA"), huella("TOMACORRIENTE DOBLE POLO TIERRA"));
  assert.notEqual(huella("BREAKER 20 A"), huella("BREAKER 20")); // amperios
  assert.equal(huella("BREAKER 20A"), huella("breaker 20 a"));
  assert.notEqual(huella("TUBO SIN ROSCA"), huella("TUBO ROSCA"));
});

test("revisar datos: repetidos, misma referencia, nombres, referencias con la marca, negativos, sin precio y sin barras", () => {
  const columnas = ["codigo", "nombre", "referencia", "barras", "marca", "tipo", "activo", "disponible"].map((clave) => ({ clave, titulo: clave }))
    .concat([{ clave: "bodega:9", titulo: "Bodega CR 9", nombre: "CR 9" }, { clave: "precio:COP|1", titulo: "Precio de venta 1" }]);
  const catalogo = App.catalogo.armar({ columnas, filas: [
    ["1", "CABLE #12 ROJO", "THW12R", "7701", "", "Producto", "Sí", 10, 10, 5000],
    ["2", "cable rojo 12", "SCHNEIDER", "7701", "", "Producto", "Sí", 3, 3, 5000],
    ["3", "BREAKER 20A", "SCHNEIDER", "7702", "", "Producto", "Sí", -2, -2, 30000],
    ["4", "BREAKER 30A", "schneider", "", "", "Producto", "Sí", 4, 4, null],
    ["5", "TOMA  DOBLE", "N/A", "7703", "LEVITON", "Producto", "Sí", 1, 1, 9000],
    ["6", "CABLE ROJO 12", "", "", "", "Producto", "No", 0, 0, 5000],      // inactivo: no se revisa
    ["7", "INSTALACION", "", "", "", "Servicio", "Sí", null, null, 50000], // servicio: no lleva barras
    ["8", "CABLE THW 12 ROJO", "thw 12r", "7704", "", "Producto", "Sí", 2, 2, 5000]  // misma referencia que el 1
  ] });
  const r = App.revision.analizar(catalogo);
  const de = (clave) => (r.puntos.find((p) => p.clave === clave) || { casos: [] }).casos.map((c) => c.producto.codigo);
  assert.equal(r.revisados, 7);
  igual(de("repetidos"), ["1", "2"]);
  igual(de("barrasRepetidas"), ["1", "2"]);
  igual(de("referenciasRepetidas"), ["1", "8"]);
  igual(de("marcaEnReferencia"), ["2", "3", "4"]);  // SCHNEIDER en 3 productos; «N/A» solo una vez
  igual(de("nombres"), ["2", "5"]);
  igual(de("negativos"), ["3"]);
  igual(de("sinPrecio"), ["4"]);
  igual(de("sinBarras"), ["4"]);
  const ficha = (codigo) => r.productos.find((f) => f.producto.codigo === codigo);
  assert.equal(ficha("2").nombre, "CABLE ROJO 12");
  assert.equal(ficha("5").nombre, "TOMA DOBLE");
  assert.equal(ficha("3").marca, "SCHNEIDER");
  assert.equal(ficha("1").grupo, ficha("2").grupo);
  assert.equal(r.puntos.find((p) => p.clave === "negativos").casos[0].nota, "CR 9: -2 · Disponible: -2");
  assert.equal(ficha("7"), undefined);
  const csv = App.csv.revision([{ producto: ficha("2").producto, que: "Nombres", nota: "", nombre: "CABLE ROJO 12", marca: "", grupo: 1 }]).split("\r\n");
  assert.equal(csv[1], '"2";"cable rojo 12";"SCHNEIDER";"";"7701";"";3;"Nombres";"";"CABLE ROJO 12";"";1');
  igual(App.revision.analizar(null).puntos, []);
});
