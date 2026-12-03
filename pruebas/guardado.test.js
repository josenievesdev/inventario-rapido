/* Las dos copias del guardado local. Ejecutar desde la carpeta del proyecto: node --test */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const V2 = "inventario-rapido/v2/";
const codigo = fs.readFileSync(path.join(__dirname, "..", "js", "datos", "almacen.js"), "utf8");

/** Abre la aplicación (solo el guardado) con dos discos simulados que se conservan entre una vez y otra. */
async function abrir({ local = new Map(), disco = new Map(), hayDisco = true, ahora = Date.now() } = {}) {
  const localStorage = new Proxy({}, {
    get: (_, nombre) => ({
      getItem: (k) => (local.has(k) ? local.get(k) : null),
      setItem: (k, v) => { local.set(k, String(v)); },
      removeItem: (k) => { local.delete(k); }
    })[nombre],
    ownKeys: () => [...local.keys()],
    getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true })
  });
  const respaldo = {
    abrir: async () => hayDisco,
    leerTodo: async () => new Map(disco),
    anotar: (clave, texto) => { if (hayDisco) disco.set(clave, texto); },
    olvidar: async (claves) => { claves.forEach((clave) => disco.delete(clave)); }
  };
  class Reloj extends Date { static now() { return ahora; } }
  const contexto = vm.createContext({ localStorage, App: { respaldo }, Date: Reloj, console: { error() {} } });
  vm.runInContext(codigo, contexto);
  const almacen = vm.runInContext("App.almacen", contexto);
  const { recuperados } = await almacen.preparar();
  return { almacen, local, disco, recuperados, nombres: () => almacen.cargarProductos().map((p) => p.nombre).sort().join() };
}
const producto = (id, nombre, datos) => ({ id, codigo: "0000", nombre, ...datos });
const copiar = (mapa) => new Map(mapa);

test("cada cambio queda en las dos copias", async () => {
  const a = await abrir();
  a.almacen.guardarProducto(producto("a", "Uno"));
  a.almacen.escribir("siguiente", 1);
  assert.equal(a.local.get(V2 + "producto/a"), a.disco.get("producto/a"));
  assert.equal(a.local.get(V2 + "siguiente"), a.disco.get("siguiente"));
  assert.equal(a.almacen.leer("siguiente", 0), 1);
});

test("apagón: lo que la primera copia perdió vuelve desde la segunda", async () => {
  const a = await abrir();
  a.almacen.guardarProducto(producto("a", "Uno"));
  const antes = copiar(a.local);
  a.almacen.guardarProducto(producto("a", "Uno corregido"));
  a.almacen.guardarProducto(producto("b", "Dos"));
  const b = await abrir({ local: antes, disco: a.disco });
  assert.equal(b.nombres(), "Dos,Uno corregido");
  assert.equal(b.recuperados, 2);
  assert.equal((await abrir({ local: b.local, disco: b.disco })).recuperados, 0);
});

test("apagón después de borrar: lo borrado no revive", async () => {
  const a = await abrir();
  a.almacen.guardarProducto(producto("a", "Uno"));
  const antes = copiar(a.local);
  a.almacen.quitarProducto("a");
  const b = await abrir({ local: antes, disco: a.disco });
  assert.equal(b.nombres(), "");
  assert.equal(b.recuperados, 0);
});

test("si la segunda copia quedó atrás, se pone al día", async () => {
  const a = await abrir();
  a.almacen.guardarProducto(producto("a", "Uno"));
  const atras = copiar(a.disco);
  a.almacen.guardarProducto(producto("a", "Corregido"));
  a.almacen.guardarProducto(producto("b", "Dos"));
  a.almacen.quitarProducto("b");
  const b = await abrir({ local: a.local, disco: atras });
  assert.equal(b.nombres(), "Corregido");
  assert.equal((await abrir({ disco: b.disco })).nombres(), "Corregido");
});

test("sin una de las dos copias no se pierde nada", async () => {
  const a = await abrir();
  a.almacen.guardarProducto(producto("a", "Uno"));
  a.almacen.escribir("url", "https://x/exec");
  const soloDisco = await abrir({ disco: copiar(a.disco) });
  assert.equal(soloDisco.nombres() + soloDisco.almacen.leer("url", ""), "Unohttps://x/exec");
  const soloLocal = await abrir({ local: copiar(a.local) });
  assert.equal(soloLocal.nombres(), "Uno");
  assert.equal((await abrir({ local: copiar(a.local), hayDisco: false })).nombres(), "Uno");
});

test("un dato dañado se repara con la otra copia", async () => {
  const a = await abrir();
  a.almacen.guardarProducto(producto("a", "Uno"));
  a.almacen.guardarProducto(producto("b", "Dos"));
  a.local.set(V2 + "producto/a", "{roto");
  a.disco.set("producto/b", "{roto");
  const b = await abrir({ local: a.local, disco: a.disco });
  assert.equal(b.nombres(), "Dos,Uno");
  assert.equal((await abrir({ disco: b.disco })).nombres(), "Dos,Uno");
});

test("aunque el reloj del equipo se atrase años, gana el cambio más nuevo", async () => {
  const a = await abrir({ ahora: 2000000000000 });
  a.almacen.guardarProducto(producto("a", "Antes"));
  const antes = copiar(a.local);
  const b = await abrir({ local: a.local, disco: a.disco, ahora: 1000 });
  b.almacen.guardarProducto(producto("a", "Después"));
  assert.equal((await abrir({ local: antes, disco: b.disco, ahora: 1000 })).nombres(), "Después");
});

test("las marcas de borrado se limpian solas y sin revivir nada", async () => {
  let a = await abrir();
  a.almacen.guardarProducto(producto("a", "Uno"));
  a.almacen.quitarProducto("a");
  for (let i = 0; i < 3; i++) a = await abrir({ local: a.local, disco: a.disco });
  assert.equal(a.local.size + a.disco.size, 0);
});

test("pasa los datos de la primera versión y no toca lo que no entiende", async () => {
  const local = new Map(Object.entries({
    "inventario-rapido/producto/a": JSON.stringify(producto("a", "Viejo", { estado: "subido", actualizado: "2026-01-01" })),
    "inventario-rapido/siguiente": "7", "inventario-rapido/url": '"https://x/exec"', "inventario-rapido/hoja": '"Mi hoja"',
    "inventario-rapido/porBorrar": '["z"]', "inventario-rapido/borrador": '{"nombre":"a medias"}',
    "inventario-rapido/producto/roto": "{no es json", "inventario-rapido/producto/raro": '{"id":5}', "otra-app": "intacta"
  }));
  const a = await abrir({ local });
  assert.equal(a.nombres(), "Viejo");
  assert.deepEqual([a.almacen.leer("siguiente", 0), a.almacen.leer("url", ""), a.almacen.leer("hoja", "")], [7, "https://x/exec", "Mi hoja"]);
  assert.equal(JSON.stringify(a.almacen.leer("porBorrar", [])) + a.almacen.leer("borrador", {}).nombre, '["z"]a medias');
  assert.deepEqual([...local.keys()].filter((k) => !k.startsWith(V2)).sort(), ["inventario-rapido/producto/raro", "inventario-rapido/producto/roto", "otra-app"]);
  assert.ok(a.disco.has("producto/a"));
});

test("si después se usa una copia vieja del programa, solo entra lo que sea más nuevo", async () => {
  const a = await abrir();
  a.almacen.guardarProducto(producto("a", "Actual", { estado: "subido", actualizado: "2026-05-01" }));
  a.almacen.guardarProducto(producto("b", "Actual", { estado: "subido", actualizado: "2026-05-01" }));
  a.almacen.escribir("siguiente", 20);
  const vieja = (id, datos) => a.local.set("inventario-rapido/producto/" + id, JSON.stringify(producto(id, "De la vieja", datos)));
  vieja("a", { estado: "subido", actualizado: "2026-01-01" });
  vieja("b", { estado: "pendiente", actualizado: "2026-06-01" });
  vieja("c", { estado: "pendiente", actualizado: "2026-06-01" });
  a.local.set("inventario-rapido/siguiente", "3");
  const b = await abrir({ local: a.local, disco: a.disco });
  assert.equal(b.almacen.cargarProductos().map((p) => p.id + p.nombre).sort().join(), "aActual,bDe la vieja,cDe la vieja");
  assert.equal(b.almacen.leer("siguiente", 0), 20);
});
