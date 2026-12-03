/* La parte de Siigo de apps-script/Codigo.gs, contra un Siigo y una hoja simulados. Ejecutar desde la carpeta del proyecto: node --test */
const test = require("node:test");
const assert = require("node:assert/strict");
const { crearGoogle } = require("./hoja-simulada.js");
const { crearSiigo, productoSiigo, productosReales, USUARIO, LLAVE, PARTNER } = require("./siigo-simulado.js");

const CREDENCIALES = { SIIGO_USUARIO: USUARIO, SIIGO_ACCESS_KEY: LLAVE, SIIGO_PARTNER_ID: PARTNER };
const muchos = (cantidad) => [...productosReales(), ...Array.from({ length: cantidad - 3 }, (_, i) => productoSiigo(i + 1))];

function preparar({ productos = muchos(250), credenciales = CREDENCIALES, latencia } = {}) {
  const siigo = crearSiigo({ productos, ...(latencia === undefined ? {} : { latencia }) });
  const google = crearGoogle({ siigo });
  google.instalar();
  google.propiedades(credenciales);
  return { google, siigo };
}
const actualizar = (google) => google.post({ accion: "siigoActualizar" });
const pestana = (google) => google.pestana("Siigo");
const TITULOS = ["Código", "Producto", "Referencia", "Código de barras", "Grupo", "Tipo", "Unidad", "Activo", "Controla inventario", "Disponible",
  "Bodega CR 9", "Bodega CR 11", "Precio de venta 1", "Precio de venta 2", "Precio incluye IVA", "Impuestos", "Marca", "Modelo", "Creado",
  "Última modificación", "ID Siigo"];

test("sin la llave en las Propiedades del script dice qué falta y no llama a Siigo", () => {
  const { google, siigo } = preparar({ credenciales: { SIIGO_USUARIO: USUARIO } });
  const respuesta = actualizar(google);
  assert.equal(respuesta.ok, false);
  assert.match(respuesta.error, /Propiedades del script, agrega SIIGO_ACCESS_KEY, SIIGO_PARTNER_ID\./);
  assert.throws(() => google.editor("probarSiigo"), /SIIGO_ACCESS_KEY/);
  google.propiedades({ ...CREDENCIALES, SIIGO_PARTNER_ID: "MCP Claude" });
  assert.match(actualizar(google).error, /SIIGO_PARTNER_ID debe tener/);
  assert.equal(siigo.peticiones.length, 0);
  assert.equal(pestana(google), null);
});

test("probarSiigo comprueba la llave desde el editor sin escribir nada", () => {
  const { google, siigo } = preparar();
  const resumen = google.editor("probarSiigo");
  assert.deepEqual({ ...resumen, bodegas: [...resumen.bodegas] }, { bodegas: ["CR 9", "CR 11"], productos: 250, peticiones: 3 });
  assert.ok(google.consola().some((linea) => linea.startsWith("Siigo responde")));
  assert.deepEqual(siigo.peticiones.map((p) => p.metodo + " " + p.ruta), ["POST /auth", "GET /v1/warehouses", "GET /v1/products"]);
  assert.equal(pestana(google), null);
});

test("descarga todo a la pestaña Siigo: un producto por fila y un dato por columna", () => {
  const { google } = preparar();
  const inventario = JSON.stringify(google.inventario().vista());
  const respuesta = actualizar(google);
  assert.ok(respuesta.ok, respuesta.error);
  assert.equal(respuesta.siigo.productos, 250);
  ["hoja", "enlace", "columnas"].forEach((clave) => assert.ok(respuesta[clave], clave)); // como toda respuesta del script

  const hoja = pestana(google);
  const [titulos, ...filas] = hoja.vista();
  assert.deepEqual(titulos, TITULOS);
  assert.equal(filas.length, 250);
  const tabla = hoja.tabla();
  const toma = tabla.find((fila) => fila.Referencia === "ETI138");
  assert.equal(toma["Código"], "0101543");                   // texto: conserva el cero
  assert.equal(toma.Producto + " · " + toma.Grupo, "TOMA DOBLE GFCI 15A · 5. Tomas e interruptores");
  assert.equal(toma["Bodega CR 9"], 10);
  assert.equal(toma["Bodega CR 11"], "");                    // Siigo no la trae: vacío, no cero
  assert.equal(toma["Precio de venta 1"], 60000);
  assert.equal(toma["Precio incluye IVA"] + " " + toma.Impuestos + " " + toma.Activo, "Sí IVA 19% Sí");
  const interruptor = tabla.find((fila) => fila["Código"] === "0101542");
  assert.equal(interruptor.Disponible, 23.5);                // las cantidades pueden tener decimales
  assert.equal(interruptor["Bodega CR 11"], 3.5);
  assert.equal(interruptor["Código de barras"], "7701234567890");
  assert.equal(interruptor.Marca + "/" + interruptor.Modelo, "Leviton/X-2");
  assert.ok(interruptor.Creado instanceof Date);
  const malla = tabla.find((fila) => fila["Código"] === "0101544");
  assert.equal(malla.Unidad, "ROLLO");
  assert.equal(malla["Precio de venta 1"] + malla["Última modificación"] + malla.Referencia, "");
  const codigos = tabla.map((fila) => fila["Código"]);
  assert.deepEqual(codigos, [...codigos].sort());           // ordenado por código

  assert.equal(JSON.stringify(google.inventario().vista()), inventario); // el conteo no se toca
  assert.deepEqual(google.nombres(), ["Inventario", "Hoja 1", "Siigo"]);
  assert.equal(hoja.congeladas(), 1);
  assert.match(hoja.notas["1,1"], /Se reemplaza completa/);
});

test("solo lee: a Siigo van el token y consultas GET, todas con Partner-Id", () => {
  const { google, siigo } = preparar();
  assert.ok(actualizar(google).ok);
  const [token, ...consultas] = siigo.peticiones;
  assert.equal(token.metodo + " " + token.ruta, "POST /auth");
  assert.deepEqual(JSON.parse(token.cuerpo), { username: USUARIO, access_key: LLAVE });
  assert.ok(consultas.length && consultas.every((p) => p.metodo === "GET" && p.cuerpo === undefined && p.cabeceras.Authorization === "Bearer token-1"));
  assert.ok(siigo.peticiones.every((p) => p.cabeceras["Partner-Id"] === PARTNER && p.muteHttpExceptions === true && p.followRedirects === false));
  assert.deepEqual([...new Set(consultas.map((p) => p.ruta))], ["/v1/warehouses", "/v1/products"]);
  assert.deepEqual(consultas.filter((p) => p.ruta === "/v1/products").map((p) => p.parametros.page + "/" + p.parametros.page_size), ["1/100", "2/100", "3/100"]);
});

test("el candado no deja escribir en Siigo aunque el script lo intente", () => {
  const { google, siigo } = preparar();
  const base = "https://api.siigo.com";
  const intentos = [
    { url: base + "/v1/products", method: "post", payload: "{}" },
    { url: base + "/v1/products/1", method: "put", payload: "{}" },
    { url: base + "/v1/products/1", method: "delete" },
    { url: base + "/v1/products/1", method: "patch", payload: "{}" },
    { url: base + "/v1/invoices", method: "post", payload: "{}" },
    { url: base + "/v1/journals", method: "POST", payload: "{}" },
    { url: base + "/v1/products", method: "get", payload: "{}" },
    { url: base + "/v1/products" },
    { url: base + "/v1/../auth", method: "get" },
    { url: base + "/auth?x=1", method: "post", payload: "{}" },
    { url: base + ".otro.com/v1/products", method: "get" },
    { url: "http://api.siigo.com/v1/products", method: "get" }
  ];
  intentos.forEach((solicitud) => assert.throws(() => google.contexto.enviarASiigo([solicitud]), /Bloqueado: este script solo lee de Siigo/, JSON.stringify(solicitud)));
  const mezcla = [{ url: base + "/v1/products", method: "get" }, { url: base + "/v1/products/1", method: "delete" }];
  assert.throws(() => google.contexto.enviarASiigo(mezcla), /Bloqueado/); // una mala detiene toda la tanda
  assert.equal(siigo.peticiones.length, 0);
});

test("la llave no sale de las Propiedades: ni a la hoja, ni a las respuestas, ni a la consola", () => {
  const revisar = (google, textos) => {
    const todo = [...textos.map((t) => JSON.stringify(t)), ...google.consola(), ...google.libro.getSheets().map((h) => JSON.stringify(h.vista())),
      ...[...google.todasLasPropiedades()].filter(([clave]) => clave !== "SIIGO_ACCESS_KEY").map(([, valor]) => valor)].join("\n");
    assert.ok(!todo.includes(LLAVE) && !todo.includes("token-1"));
  };
  const { google } = preparar();
  revisar(google, [actualizar(google), google.post({ accion: "siigo" }), google.get(), google.post({ accion: "leer" }), google.editor("probarSiigo")]);

  const mala = preparar({ credenciales: { ...CREDENCIALES, SIIGO_ACCESS_KEY: "otra-llave-equivocada" } });
  const respuesta = actualizar(mala.google);
  assert.match(respuesta.error, /The access key ••• is not valid/); // Siigo la repitió en el mensaje: se tapa
  assert.ok(!JSON.stringify(respuesta).includes("otra-llave-equivocada"));
});

test("si la llave o el Partner-ID están mal, se detiene en la primera petición y no toca la hoja", () => {
  const llave = preparar({ credenciales: { ...CREDENCIALES, SIIGO_ACCESS_KEY: "llave-equivocada-123" } });
  assert.match(actualizar(llave.google).error, /^Siigo no aceptó las credenciales: HTTP 401 \(sin autorización\)/);
  assert.equal(llave.siigo.peticiones.length, 1);
  assert.equal(pestana(llave.google), null);

  const partner = preparar({ credenciales: { ...CREDENCIALES, SIIGO_PARTNER_ID: "OtraApp" } });
  assert.match(actualizar(partner.google).error, /HTTP 400 \(datos no válidos\) · invalid_partner_id/);
  assert.equal(partner.siigo.peticiones.length, 1);
});

test("el token se guarda: otra actualización no lo vuelve a pedir; si Siigo lo da por vencido, pide uno nuevo una vez", () => {
  const { google, siigo } = preparar();
  const veces = () => siigo.contar((p) => p.ruta === "/auth");
  google.editor("actualizarSiigo");
  google.editor("actualizarSiigo");
  assert.equal(veces(), 1);
  siigo.vencerTokens();
  assert.equal(google.editor("actualizarSiigo").productos, 250);
  assert.equal(veces(), 2);
  google.reloj.avanzar(6 * 3600 * 1000); // Google guarda el token 6 horas como mucho
  google.editor("actualizarSiigo");
  assert.equal(veces(), 3);
});

test("si Siigo pide ir más despacio (429), falla un momento o se cae la conexión, espera y sigue", () => {
  const { google, siigo } = preparar();
  siigo.fallar("/v1/warehouses", 0, 1);
  siigo.fallar("page=2&", 429, 2);
  siigo.fallar("page=3&", 503, 1);
  const respuesta = actualizar(google);
  assert.ok(respuesta.ok, respuesta.error);
  assert.equal(pestana(google).tabla().length, 250);
  assert.ok(google.reloj.dormidas.includes(5000) && google.reloj.dormidas.includes(15000));
});

test("si Siigo sigue fallando a mitad, la copia anterior queda entera y después se puede volver a intentar", () => {
  const { google, siigo } = preparar();
  google.editor("actualizarSiigo");
  const antes = JSON.stringify(pestana(google).vista());
  siigo.productos = muchos(400);
  siigo.fallar("page=3&", 500, 10);
  assert.throws(() => google.editor("actualizarSiigo"), /Siigo no entregó \/v1\/products: HTTP 500 \(error de Siigo\).*No se cambió nada/);
  assert.equal(JSON.stringify(pestana(google).vista()), antes);
  siigo.fallas.length = 0;
  assert.equal(google.editor("actualizarSiigo").productos, 400);
});

test("si alguien crea o borra productos en Siigo mientras se descarga, no se escribe nada", () => {
  const { google, siigo } = preparar();
  siigo.alPedir = (peticion) => { if (peticion.parametros.page === "2") siigo.productos.splice(0, 5); };
  const respuesta = actualizar(google);
  assert.match(respuesta.error, /cambió mientras se descargaba \(llegaron 245 de 250 productos\)\. No se cambió nada/);
  assert.equal(pestana(google), null);
});

test("si Siigo responde muy lento, se detiene antes del límite de Google y no escribe nada", () => {
  const { google } = preparar({ productos: muchos(2000), latencia: 50000 });
  const inicio = google.reloj.ahora();
  assert.match(actualizar(google).error, /muy lento\. No se cambió nada/);
  assert.equal(pestana(google), null);
  assert.ok(google.reloj.ahora() - inicio < 360000, "Google lo habría detenido");
});

test("si falta autorizar la conexión en Google, dice qué hacer y no reintenta", () => {
  const { google } = preparar();
  google.usarSiigo({
    latencia: 0,
    responder() { throw new Error("Exception: You do not have permission to call UrlFetchApp.fetchAll. Required permissions: https://www.googleapis.com/auth/script.external_request"); }
  });
  assert.match(actualizar(google).error, /probarSiigo.*nueva versión/);
  assert.deepEqual(google.reloj.dormidas, []);
});

test("una pestaña «Siigo» que no es de este script no se toca ni se gastan peticiones", () => {
  const { google, siigo } = preparar();
  const ajena = google.libro.insertSheet("Siigo", 2);
  ajena.crudo(1, 1, "Mis notas");
  assert.match(actualizar(google).error, /Ya hay una pestaña «Siigo» con otros datos/);
  assert.deepEqual(ajena.vista(), [["Mis notas"]]);
  assert.equal(siigo.peticiones.length, 0);
  assert.equal(google.post({ accion: "siigo" }).siigo, null);
});

test("con 7.198 productos: 72 páginas, unas 60 peticiones por minuto y a tiempo", () => {
  const { google, siigo } = preparar({ productos: muchos(7198) });
  const inicio = google.reloj.ahora();
  const respuesta = actualizar(google);
  assert.ok(respuesta.ok, respuesta.error);
  assert.equal(respuesta.siigo.productos, 7198);
  assert.equal(pestana(google).getLastRow(), 7199);
  assert.equal(siigo.contar((p) => p.ruta === "/v1/products"), 72);
  const tiempos = siigo.peticiones.map((p) => p.cuando);
  tiempos.forEach((t) => assert.ok(tiempos.filter((otro) => otro >= t && otro < t + 60000).length <= 64, "más de 64 en un minuto"));
  const segundos = (google.reloj.ahora() - inicio) / 1000;
  assert.ok(segundos < 120, "tardó " + segundos + " s");
});

test("desde la aplicación: una descarga a la vez y no más de una cada 10 minutos", () => {
  const { google, siigo } = preparar();
  assert.ok(actualizar(google).ok);
  const pedidas = siigo.peticiones.length;
  assert.match(actualizar(google).error, /se actualizó hace poco\. Puedes volver a intentarlo en 10 minutos/);
  assert.equal(siigo.peticiones.length, pedidas);
  assert.ok(google.editor("actualizarSiigo"), "desde el editor o el menú no hay que esperar");
  google.reloj.avanzar(10 * 60000);
  assert.ok(actualizar(google).ok);

  google.reloj.avanzar(10 * 60000);
  google.propiedades({ SIIGO_DESCARGANDO: google.reloj.ahora() - 60000 }); // otra empezó hace un minuto
  assert.match(actualizar(google).error, /Ya se está descargando/);
  assert.throws(() => google.editor("actualizarSiigo"), /Ya se está descargando/);
  google.reloj.avanzar(7 * 60000); // si se cortó sin avisar, no bloquea para siempre
  assert.ok(actualizar(google).ok);
});

test("tras una falla se puede reintentar al minuto", () => {
  const { google } = preparar({ credenciales: { ...CREDENCIALES, SIIGO_ACCESS_KEY: "equivocada-123" } });
  assert.match(actualizar(google).error, /no aceptó/);
  assert.match(actualizar(google).error, /La última actualización falló\. Puedes volver a intentarlo en 1 minuto\./);
  google.propiedades(CREDENCIALES);
  google.reloj.avanzar(60000);
  assert.ok(actualizar(google).ok);
});

test("la aplicación recibe el catálogo de la pestaña sin llamar a Siigo, y si ya lo tiene no se le repite", () => {
  const { google, siigo } = preparar();
  assert.equal(google.post({ accion: "siigo" }).siigo, null); // aún no se ha descargado
  const { siigo: resumen } = actualizar(google);
  const pedidas = siigo.peticiones.length;
  const respuesta = google.post({ accion: "siigo" });
  ["hoja", "enlace", "columnas"].forEach((clave) => assert.ok(respuesta[clave], clave));
  const catalogo = respuesta.siigo;
  assert.equal(siigo.peticiones.length, pedidas);
  assert.equal(catalogo.fecha, resumen.fecha);
  assert.equal(catalogo.filas.length, 250);
  const claves = catalogo.columnas.map((c) => c.clave);
  const dato = (fila, clave) => fila[claves.indexOf(clave)];
  assert.deepEqual(claves.slice(0, 3), ["codigo", "nombre", "referencia"]);
  const toma = catalogo.filas.find((fila) => dato(fila, "referencia") === "ETI138");
  assert.deepEqual([dato(toma, "codigo"), dato(toma, "bodega:9"), dato(toma, "bodega:10"), dato(toma, "precio:COP|1")], ["0101543", 10, null, 60000]);
  assert.equal(dato(toma, "creado"), "2026-11-01T10:00:00.000Z");
  assert.equal(catalogo.columnas[claves.indexOf("bodega:10")].nombre, "CR 11");
  assert.match(catalogo.enlace, /\/edit#gid=\d+$/);
  const igual = google.post({ accion: "siigo", fecha: catalogo.fecha }).siigo;
  assert.deepEqual(igual, { fecha: catalogo.fecha, productos: 250, enlace: catalogo.enlace, sinCambios: true });
});

test("al volver a descargar con menos productos o bodegas no quedan restos", () => {
  const { google, siigo } = preparar({ productos: muchos(300) });
  google.editor("actualizarSiigo");
  const ancho = pestana(google).getLastColumn();
  siigo.bodegas = [{ id: 9, name: "CR 9", active: true }];
  siigo.productos = muchos(120).map((p) => ({ ...p, warehouses: (p.warehouses || []).filter((b) => b.id === 9) }));
  google.editor("actualizarSiigo");
  const hoja = pestana(google);
  assert.equal(hoja.getLastRow(), 121);
  assert.equal(hoja.getLastColumn(), ancho - 1);
  assert.ok(!hoja.vista()[0].includes("Bodega CR 11"));
  assert.equal(google.post({ accion: "siigo" }).siigo.filas.length, 120);
});

test("los códigos conservan los ceros aunque alguien quite el formato de texto en la pestaña", () => {
  const { google } = preparar();
  google.editor("actualizarSiigo");
  pestana(google).quitarFormatos();
  const leidos = () => {
    const { columnas, filas } = google.post({ accion: "siigo" }).siigo;
    return filas.map((fila) => fila[columnas.findIndex((c) => c.clave === "codigo")]);
  };
  assert.ok(leidos().includes("0101543"));
  google.editor("actualizarSiigo");
  assert.ok(leidos().includes("0101543") && pestana(google).tabla().every((fila) => typeof fila["Código"] === "string"));
});

test("dos bodegas o listas con el mismo nombre quedan en columnas distintas", () => {
  const siigo = crearSiigo({ productos: [productoSiigo(1, { warehouses: [{ id: 9, name: "Principal", quantity: 1 }, { id: 12, name: "Principal", quantity: 2 }] })] });
  siigo.bodegas = [{ id: 9, name: "Principal", active: true }, { id: 12, name: "Principal", active: true }, { id: 13, name: "Cerrada", active: false }];
  const google = crearGoogle({ siigo });
  google.instalar();
  google.propiedades(CREDENCIALES);
  google.editor("actualizarSiigo");
  const [titulos, fila] = google.pestana("Siigo").vista();
  assert.ok(titulos.includes("Bodega Principal") && titulos.includes("Bodega Principal (2)") && !titulos.includes("Bodega Cerrada"));
  assert.equal(new Set(titulos).size, titulos.length);
  assert.equal(fila[titulos.indexOf("Bodega Principal (2)")], "2");
});
