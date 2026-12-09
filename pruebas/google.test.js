/* El apps-script/Codigo.gs real contra una hoja simulada. Ejecutar desde la carpeta del proyecto: node --test */
const test = require("node:test");
const assert = require("node:assert/strict");
const { crearGoogle } = require("./hoja-simulada.js");

let consecutivo = 0;
const nuevo = (datos) => ({
  id: "id-de-prueba-" + (consecutivo += 1), codigo: "0000", nombre: "Café", sku: "0077", precioCompra: 1500, precioVenta: 2500.5, stock: 3,
  registrado: "2026-11-30T15:00:00.000Z", actualizado: "2026-11-30T15:00:00.000Z", cambios: null, ...datos
});
const preparado = () => { const google = crearGoogle(); google.instalar(); return google; };
const guardar = (google, productos, borrar = []) => google.post({ accion: "guardar", productos, borrar });

test("sin instalar explica qué falta; instalado funciona publicado", () => {
  const google = crearGoogle();
  assert.match(google.get().error, /instalar/);
  google.instalar();
  const { ok, mensaje, hoja } = google.get();
  assert.deepEqual({ ok, mensaje, hoja }, { ok: true, mensaje: "Conexión activa", hoja: "Mi inventario" });
});

test("la pestaña que se ve al instalar y al reabrir es donde caen los productos", () => {
  const google = preparado();
  guardar(google, [nuevo()]);
  assert.deepEqual(google.nombres(), ["Inventario", "Hoja 1"]); // sin una segunda tabla igual y vacía
  assert.equal(google.seVe(), "Inventario");
  assert.equal(google.alReabrir(), "Inventario");
  assert.equal(google.inventario().tabla().length, 1);
});

test("si alguien borra la pestaña Inventario, se vuelve a crear de primera", () => {
  const google = preparado();
  google.libro.deleteSheet(google.inventario());
  assert.ok(guardar(google, [nuevo()]).ok);
  assert.equal(google.alReabrir(), "Inventario");
  assert.equal(google.inventario().tabla().length, 1);
});

test("instalar ordena una hoja hecha con la versión anterior sin perder datos", () => {
  const google = preparado();
  guardar(google, [nuevo()]);
  google.libro.insertSheet("Eliminados", 2);                        // como quedaba antes: vacía, con los mismos títulos
  google.inventario().vista()[0].forEach((titulo, i) => google.eliminados().crudo(1, i + 1, titulo));
  google.libro.setActiveSheet(google.libro.getSheetByName("Hoja 1"));
  google.libro.moveActiveSheet(1);
  assert.deepEqual(google.nombres(), ["Hoja 1", "Inventario", "Eliminados"]);
  google.instalar();
  assert.deepEqual(google.nombres(), ["Inventario", "Hoja 1"]);
  assert.equal(google.seVe(), "Inventario");
  assert.equal(google.inventario().tabla()[0]["Código"], "0000");
});

test("instalar no borra Eliminados si tiene algo, ni una pestaña ajena con ese nombre", () => {
  const google = preparado();
  const producto = nuevo();
  guardar(google, [producto]);
  guardar(google, [], [producto.id]);
  google.instalar();
  assert.equal(google.eliminados().tabla().length, 1);
  assert.equal(google.nombres().at(-1), "Eliminados");

  const otro = crearGoogle();
  otro.libro.insertSheet("Eliminados").crudo(1, 1, "Mi lista personal");
  otro.instalar();
  assert.deepEqual(otro.eliminados().vista(), [["Mi lista personal"]]);
});

test("cada respuesta trae el enlace directo a la pestaña", () => {
  const google = preparado();
  const esperado = "https://docs.google.com/spreadsheets/d/" + google.libro.getId() + "/edit#gid=" + google.inventario().getSheetId();
  assert.equal(google.get().enlace, esperado);
  ["probar", "leer", "guardar"].forEach((accion) => assert.equal(google.post({ accion }).enlace, esperado, accion));
});

test("la hoja es una tabla: un título por columna, una fila por producto y tipos correctos", () => {
  const google = preparado();
  const respuesta = guardar(google, [nuevo(), nuevo({ codigo: "0001", nombre: "Azúcar", sku: "", precioCompra: null, precioVenta: null, stock: 0 })]);
  assert.ok(respuesta.ok && respuesta.resultados.every((r) => r.ok));
  const [titulos, ...filas] = google.inventario().vista();
  ["Código", "Producto", "SKU", "Precio compra", "Precio venta", "Stock contado", "Fecha registro", "Última actualización", "ID"]
    .forEach((titulo) => assert.ok(titulos.includes(titulo), titulo));
  assert.ok(titulos.every(Boolean));
  assert.equal(new Set(titulos).size, titulos.length);
  assert.equal(filas.length, 2);
  const visto = (titulo) => filas[0][titulos.indexOf(titulo)];
  const [cafe, azucar] = google.inventario().tabla();
  assert.equal(cafe["Código"], "0000");                      // texto: conserva los ceros
  assert.equal(cafe.SKU, "0077");
  assert.equal(cafe["Precio compra"], 1500);                 // número, no texto
  assert.equal(cafe["Precio venta"], 2500.5);
  assert.equal(cafe["Stock contado"], 3);
  assert.ok(cafe["Fecha registro"] instanceof Date);         // fecha de verdad
  assert.equal(azucar["Precio compra"], "");                 // vacío, no cero
  assert.equal(azucar["Stock contado"], 0);
  assert.equal(visto("Precio compra"), "1500");              // sin $ ni puntos
  assert.match(visto("Fecha registro"), /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/);
});

test("lo contado puede tener decimales y en la hoja se ven aunque quede el formato entero de la versión anterior", () => {
  const google = preparado();
  const hoja = google.inventario();
  guardar(google, [nuevo({ stock: 7 })]);
  const columna = hoja.columna("Stock contado");
  hoja.getRange(2, columna, hoja.getMaxRows() - 1, 1).setNumberFormat("0"); // así dejaba la columna la versión de solo enteros
  const metros = nuevo({ codigo: "0001", nombre: "Cable por metros", sku: "", stock: 28.5 });
  assert.ok(guardar(google, [metros]).resultados[0].ok);
  const [titulos, , cable] = hoja.vista();
  assert.equal(cable[titulos.indexOf("Stock contado")], "28,5"); // no «29»
  assert.equal(hoja.tabla()[1]["Stock contado"], 28.5);
  guardar(google, [{ ...metros, stock: 12.25, cambios: ["stock"] }]);
  assert.equal(google.post({ accion: "leer" }).productos.find((p) => p.nombre === "Cable por metros").stock, 12.25);
  google.inventario().aMano(2, "Stock contado", 3.5); // escrito a mano en la hoja también sirve
  assert.deepEqual(google.post({ accion: "leer" }).problemas, []);
});

test("cada respuesta dice qué columnas conoce el script", () => {
  const google = preparado();
  ["probar", "leer", "guardar"].forEach((accion) => {
    const { columnas } = google.post({ accion });
    ["codigo", "nombre", "sku", "precioCompra", "precioVenta", "stock", "id"].forEach((clave) => assert.ok(columnas.includes(clave), accion + " " + clave));
  });
});

test("los ceros se conservan aunque alguien quite el formato de texto en la hoja", () => {
  const google = preparado();
  google.inventario().quitarFormatos();
  guardar(google, [nuevo()]);
  const [fila] = google.inventario().tabla();
  assert.equal(fila["Código"] + "/" + fila.SKU, "0000/0077");
});

test("enviar dos veces lo mismo no duplica", () => {
  const google = preparado();
  const producto = nuevo();
  guardar(google, [producto]);
  guardar(google, [producto]);
  assert.equal(google.inventario().tabla().length, 1);
});

test("un cambio escribe solo esa casilla y no pisa lo corregido a mano en la hoja", () => {
  const google = preparado();
  const producto = nuevo();
  guardar(google, [producto]);
  google.inventario().aMano(2, "Precio compra", 9999);
  guardar(google, [{ ...producto, stock: 40, cambios: ["stock"] }]);
  const [fila] = google.inventario().tabla();
  assert.equal(fila["Stock contado"], 40);
  assert.equal(fila["Precio compra"], 9999);
});

test("un código ocupado por otro producto recibe el siguiente, sin sobrescribir", () => {
  const google = preparado();
  guardar(google, [nuevo({ nombre: "Primero" })]);
  const respuesta = guardar(google, [nuevo({ nombre: "Segundo" }), nuevo({ nombre: "Tercero" })]);
  assert.deepEqual(respuesta.resultados.map((r) => r.codigo), ["0001", "0002"]);
  assert.deepEqual(google.inventario().tabla().map((f) => f.Producto), ["Primero", "Segundo", "Tercero"]);
  assert.equal(respuesta.siguiente, 3);
});

test("borrar mueve a Eliminados, no deja huecos y no reutiliza el código", () => {
  const google = preparado();
  const productos = ["0000", "0001", "0002"].map((codigo) => nuevo({ codigo, nombre: "P" + codigo }));
  guardar(google, productos);
  guardar(google, [], [productos[0].id, productos[2].id, "nunca-existio"]);
  assert.deepEqual(google.inventario().tabla().map((f) => f.Producto), ["P0001"]);
  assert.deepEqual(google.eliminados().tabla().map((f) => f["Código"]).sort(), ["0000", "0002"]);
  assert.equal(google.eliminados().tabla()[0].SKU, "0077");
  const respuesta = guardar(google, [nuevo({ codigo: "0002", nombre: "Nuevo" })]);
  assert.equal(respuesta.resultados[0].codigo, "0003");
  assert.equal(guardar(google, [productos[0]]).resultados[0].borrado, true);
});

test("se puede borrar el último producto aunque la hoja no tenga filas libres", () => {
  const google = preparado();
  const producto = nuevo();
  guardar(google, [producto]);
  google.inventario().recortar(2);
  assert.ok(guardar(google, [], [producto.id]).ok);
  assert.equal(google.inventario().tabla().length, 0);
  assert.ok(guardar(google, [nuevo({ codigo: "0001" })]).resultados[0].ok);
  assert.equal(google.inventario().tabla()[0]["Código"], "0001");
});

test("recuperar una fila copiándola desde Eliminados funciona", () => {
  const google = preparado();
  const producto = nuevo();
  guardar(google, [producto]);
  guardar(google, [], [producto.id]);
  const valores = google.eliminados().tabla()[0];
  Object.keys(valores).forEach((titulo) => google.inventario().aMano(2, titulo, valores[titulo]));
  assert.equal(google.post({ accion: "leer" }).productos.length, 1);
  assert.equal(guardar(google, [{ ...producto, stock: 8, cambios: ["stock"] }]).resultados[0].ok, true);
  assert.equal(google.inventario().tabla()[0]["Stock contado"], 8);
});

test("las filas escritas a mano reciben código, ID y fecha", () => {
  const google = preparado();
  guardar(google, [nuevo({ codigo: "0004" })]);
  google.inventario().aMano(3, "Producto", "Hecho a mano");
  google.inventario().aMano(3, "Stock contado", 7);
  const lectura = google.post({ accion: "leer" });
  const fila = google.inventario().tabla()[1];
  assert.equal(fila["Código"], "0005");
  assert.ok(fila.ID.length > 10 && fila["Fecha registro"] instanceof Date);
  assert.equal(lectura.productos.find((p) => p.nombre === "Hecho a mano").codigo, "0005");
  assert.equal(lectura.siguiente, 6);
  assert.deepEqual(google.post({ accion: "leer" }).productos, lectura.productos);
});

test("una fila copiada y pegada se vuelve un producto aparte", () => {
  const google = preparado();
  guardar(google, [nuevo()]);
  google.inventario().copiarFila(2);
  const { productos } = google.post({ accion: "leer" });
  assert.equal(new Set(productos.map((p) => p.id)).size, 2);
  assert.deepEqual(productos.map((p) => p.codigo), ["0000", "0001"]);
});

test("lo mal escrito en la hoja se avisa con su fila y no se pierde", () => {
  const google = preparado();
  guardar(google, [nuevo(), nuevo({ codigo: "0001" }), nuevo({ codigo: "0002" })]);
  google.inventario().aMano(2, "Stock contado", "muchos");
  google.inventario().aMano(3, "Precio compra", "caro");
  google.inventario().aMano(4, "Stock contado", "");
  const { productos, problemas } = google.post({ accion: "leer" });
  assert.equal(productos.length, 0);
  assert.deepEqual(problemas.map((p) => p.fila + " " + p.motivo), ["2 Stock contado no es un número válido", "3 Precio compra no es un número válido", "4 falta Stock contado"]);
});

test("se pueden agregar o mover columnas en la hoja sin dañar nada", () => {
  const google = preparado();
  const producto = nuevo();
  guardar(google, [producto]);
  google.inventario().insertarColumna(3, "Mis notas");
  google.inventario().aMano(2, "Mis notas", "no tocar");
  guardar(google, [{ ...producto, stock: 5, nombre: "Café nuevo", cambios: ["stock", "nombre"] }, nuevo({ codigo: "0001", nombre: "Otro" })]);
  const [uno, dos] = google.inventario().tabla();
  assert.equal(uno["Mis notas"], "no tocar");
  assert.equal(uno.Producto + uno["Stock contado"] + uno.SKU, "Café nuevo50077");
  assert.equal(dos.Producto + dos.SKU + dos["Código"], "Otro00770001");
  assert.equal(google.post({ accion: "leer" }).productos.length, 2);
});

/* ---------- Tocar las columnas en la hoja ---------- */

const TITULOS = ["Código", "Producto", "SKU", "Precio compra", "Precio venta", "Stock contado", "Fecha registro", "Última actualización", "ID"];
const conTres = () => {
  const google = preparado();
  const productos = [0, 1, 2].map((i) => nuevo({ codigo: "000" + i, nombre: "P" + i, sku: "00" + i, precioCompra: 100 + i, stock: i }));
  guardar(google, productos);
  return { google, hoja: google.inventario(), productos };
};
const resumen = (google) => google.post({ accion: "leer" }).productos.map((p) => [p.codigo, p.nombre, p.sku, p.precioCompra, p.stock].join("/")).sort();
const BIEN = ["0000/P0/000/100/0", "0001/P1/001/101/1", "0002/P2/002/102/2"];

test("agregar columnas al principio, en medio o al final no cambia nada", () => {
  [1, 4, 10].forEach((posicion) => {
    const { google, hoja, productos } = conTres();
    hoja.insertarColumna(posicion, "Mía");
    hoja.aMano(2, "Mía", "no tocar");
    assert.deepEqual(resumen(google), BIEN);
    guardar(google, [{ ...productos[0], stock: 9, cambios: ["stock"] }, nuevo({ codigo: "0003", nombre: "P3" })]);
    assert.equal(hoja.tabla()[0]["Mía"], "no tocar");
    assert.equal(hoja.tabla()[0]["Stock contado"], 9);
    assert.equal(hoja.tabla()[3].Producto + hoja.tabla()[3]["Código"], "P30003");
  });
});

test("mover cualquier columna a cualquier lugar no cambia nada", () => {
  TITULOS.forEach((titulo) => {
    [1, 5, 9].forEach((posicion) => {
      const { google, hoja, productos } = conTres();
      hoja.moverColumna(titulo, posicion);
      assert.deepEqual(resumen(google), BIEN, titulo + " a " + posicion);
      guardar(google, [{ ...productos[1], sku: "0099", cambios: ["sku"] }, nuevo({ codigo: "0003", nombre: "P3", sku: "0033" })]);
      const tabla = hoja.tabla();
      assert.equal(tabla[1].SKU, "0099", titulo);
      assert.equal([tabla[3]["Código"], tabla[3].Producto, tabla[3].SKU].join("/"), "0003/P3/0033", titulo);
    });
  });
});

test("renombrar o borrar una columna se detiene, dice cuál y no escribe nada; al deshacer sigue", () => {
  TITULOS.forEach((titulo) => {
    const { google, hoja } = conTres();
    const antes = JSON.stringify(hoja.vista());
    hoja.renombrarColumna(titulo, "Otro nombre");
    const mal = google.post({ accion: "leer" });
    assert.equal(mal.ok, false);
    assert.ok(mal.error.includes("«" + titulo + "»"), titulo + ": " + mal.error);
    assert.equal(guardar(google, [nuevo({ codigo: "0003" })]).ok, false);
    hoja.renombrarColumna("Otro nombre", titulo);
    assert.equal(JSON.stringify(hoja.vista()), antes, titulo + ": no se tocó la hoja");
    assert.deepEqual(resumen(google), BIEN);

    const otra = conTres();
    otra.hoja.borrarColumna(titulo);
    const columnas = otra.hoja.vista()[0].length;
    assert.ok(otra.google.post({ accion: "leer" }).error.includes("«" + titulo + "»"), titulo);
    assert.equal(otra.hoja.vista()[0].length, columnas, titulo + ": no creó otra columna");
  });
});

test("títulos repetidos, fuera de la fila 1 o borrados: avisa y no escribe", () => {
  const repetida = conTres();
  repetida.hoja.insertarColumna(1, "SKU");
  assert.match(repetida.google.post({ accion: "leer" }).error, /«SKU» está repetida/);

  const corrida = conTres();
  corrida.hoja.agregarFilaArriba("INVENTARIO 2026");
  assert.match(corrida.google.post({ accion: "leer" }).error, /fila 1/);
  corrida.hoja.quitarFilaArriba();
  assert.deepEqual(resumen(corrida.google), BIEN);

  const sinTitulos = conTres();
  sinTitulos.hoja.vaciarFila(1);
  assert.equal(guardar(sinTitulos.google, [nuevo({ codigo: "0003" })]).ok, false);
});

test("una columna nueva del programa sí se crea en una hoja que ya existía", () => {
  const { google, hoja } = conTres();
  const codigo = require("fs").readFileSync(require("path").join(__dirname, "..", "apps-script", "Codigo.gs"), "utf8");
  google.publicar(codigo.replace('  { clave: "sku"', '  { clave: "bodega", titulo: "Bodega", tipo: "texto", maximo: 40 },\n  { clave: "sku"'));
  assert.deepEqual(resumen(google), BIEN);
  assert.ok(hoja.vista()[0].includes("Bodega"));
});

test("si la columna nueva ya la tenías en la hoja, se usa esa con sus datos", () => {
  const { google, hoja } = conTres();
  hoja.insertarColumna(3, "Bodega");
  hoja.aMano(2, "Bodega", "Principal");
  const codigo = require("fs").readFileSync(require("path").join(__dirname, "..", "apps-script", "Codigo.gs"), "utf8");
  google.publicar(codigo.replace('  { clave: "sku"', '  { clave: "bodega", titulo: "Bodega", tipo: "texto", maximo: 40 },\n  { clave: "sku"'));
  assert.equal(google.post({ accion: "leer" }).productos[0].bodega, "Principal");
  assert.equal(hoja.vista()[0].filter((titulo) => titulo === "Bodega").length, 1);
});

test("si se vacían los códigos no se inventan otros: se avisa y la aplicación los devuelve", () => {
  const { google, hoja, productos } = conTres();
  hoja.vaciarColumna("Código");
  const { productos: leidos, problemas } = google.post({ accion: "leer" });
  assert.equal(leidos.length, 0);
  assert.ok(problemas.length === 3 && problemas.every((p) => p.motivo === "falta el código"));
  guardar(google, productos.map((p) => ({ ...p, cambios: null })));
  assert.deepEqual(resumen(google), BIEN);
});

test("dos filas con el mismo código escrito a mano: se avisa, no se cambia solo", () => {
  const { google, hoja } = conTres();
  hoja.aMano(4, "Código", "0000");
  assert.equal(google.post({ accion: "leer" }).problemas[0].motivo, "el código 0000 está repetido");
  assert.equal(hoja.tabla()[2]["Código"], "0000");
});

test("ordenar las filas no confunde los productos", () => {
  const { google, hoja, productos } = conTres();
  hoja.ordenarAlReves();
  guardar(google, [{ ...productos[0], stock: 50, cambios: ["stock"] }]);
  assert.equal(hoja.tabla().find((f) => f.Producto === "P0")["Stock contado"], 50);
  assert.equal(hoja.tabla().find((f) => f.Producto === "P2")["Stock contado"], 2);
});

test("una columna propia con fórmulas hasta abajo no manda los productos al final de la hoja", () => {
  const { google, hoja } = conTres();
  const columna = hoja.vista()[0].length + 1;
  for (let fila = 1; fila <= 500; fila++) hoja.crudo(fila, columna, fila === 1 ? "Ganancia" : 0);
  guardar(google, [nuevo({ codigo: "0003", nombre: "P3" })]);
  assert.equal(hoja.tabla()[3].Producto, "P3");
});

test("al borrar un producto, tus columnas propias también quedan en Eliminados", () => {
  const { google, hoja, productos } = conTres();
  hoja.insertarColumna(3, "Proveedor");
  hoja.aMano(2, "Proveedor", "Centelsa");
  hoja.aMano(4, "Proveedor", "Procables");
  guardar(google, [], [productos[0].id, productos[2].id]);
  const eliminados = () => google.eliminados().tabla().map((f) => f.Producto + ":" + f.Proveedor).sort();
  assert.deepEqual(eliminados(), ["P0:Centelsa", "P2:Procables"]);
  hoja.aMano(2, "Proveedor", "Otro");
  guardar(google, [], [productos[1].id]);
  assert.deepEqual(eliminados(), ["P0:Centelsa", "P1:Otro", "P2:Procables"]);
});

test("si la hoja no deja cambiar formatos, se guarda igual", () => {
  const { google, hoja } = conTres();
  hoja.quitarFormatos();
  hoja.tipada = true;
  assert.ok(guardar(google, [nuevo({ codigo: "0003", nombre: "P3" })]).resultados[0].ok);
  assert.equal(hoja.tabla().length, 4);
});

test("instalar otra vez respeta los anchos y colores que pusiste, y oculta el ID", () => {
  const { google, hoja } = conTres();
  assert.ok(hoja.ocultas.has(hoja.columna("ID")));
  hoja.setColumnWidth(2, 555);
  google.instalar();
  assert.equal(hoja.anchos[2], 555);
});

test("una pestaña Inventario con otros datos no se toca", () => {
  const google = crearGoogle();
  const ajena = google.libro.insertSheet("Inventario");
  ajena.crudo(1, 1, "Producto");
  ajena.crudo(2, 1, "Dato importante");
  assert.throws(() => google.instalar(), /otros datos/);
  assert.deepEqual(ajena.vista(), [["Producto"], ["Dato importante"]]);
});

test("el servidor valida por su cuenta", () => {
  const google = preparado();
  const malos = [{ nombre: "" }, { nombre: "=IMPORTXML()" }, { sku: "=1" }, { stock: -1 }, { stock: "3" }, { stock: null }, { stock: Infinity },
    { precioCompra: "caro" }, { precioVenta: -2 }, { id: "x" }, { id: 5 }, { nombre: 7 }];
  const { resultados } = guardar(google, [...malos.map(nuevo), null, "texto"]);
  assert.equal(resultados.filter((r) => r.ok).length, 0);
  assert.ok(resultados.every((r) => r.error));
  assert.equal(google.inventario().tabla().length, 0);
  assert.equal(google.post({ accion: "constructor" }).ok, false);
  assert.equal(google.post({ accion: "guardar", productos: Array(201).fill({}) }).ok, false);
  assert.equal(JSON.parse(google.textoPost("esto no es JSON")).ok, false);
});

test("un producto malo no detiene a los demás", () => {
  const google = preparado();
  const { resultados } = guardar(google, [nuevo({ codigo: "0000" }), nuevo({ codigo: "0001", stock: -1 }), nuevo({ codigo: "0002" })]);
  assert.deepEqual(resultados.map((r) => r.ok), [true, false, true]);
  assert.equal(google.inventario().tabla().length, 2);
});

test("guardar es rápido: pocas lecturas aunque haya miles de filas", () => {
  const google = preparado();
  for (let i = 0; i < 25; i++) guardar(google, Array.from({ length: 100 }, (_, j) => nuevo({ codigo: String(i * 100 + j).padStart(4, "0") })));
  assert.equal(google.inventario().tabla().length, 2500);
  const hoja = google.inventario();
  hoja.lecturas = hoja.escrituras = 0;
  guardar(google, [nuevo({ codigo: "2500" })]);
  assert.ok(hoja.lecturas <= 5 && hoja.escrituras <= 1, hoja.lecturas + " lecturas, " + hoja.escrituras + " escrituras");
});
