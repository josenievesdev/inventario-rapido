/*
 * Imita lo necesario de Google Sheets para ejecutar el apps-script/Codigo.gs real sin internet.
 * Es estricta a propósito: se comporta como Sheets en lo que suele dañar los datos.
 */
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const crypto = require("crypto");

function dos(n) { return String(n).padStart(2, "0"); }

let siguienteGid = 0;

function crearHoja(nombre, libro) {
  const gid = siguienteGid++;
  let maxFilas = 1000;
  let maxColumnas = 26;
  let congeladas = 0;
  const celdas = [];   // celdas[fila][columna] = valor
  const formatos = []; // igual, con el formato de número
  const fondos = [];   // color de cada título
  const leerCelda = (f, c) => (celdas[f] && celdas[f][c] !== undefined ? celdas[f][c] : "");
  const formatoDe = (f, c) => (formatos[f] && formatos[f][c]) || "";

  function mostrar(f, c) {
    const valor = leerCelda(f, c);
    if (valor instanceof Date) {
      return valor.getFullYear() + "-" + dos(valor.getMonth() + 1) + "-" + dos(valor.getDate()) + " " +
        dos(valor.getHours()) + ":" + dos(valor.getMinutes()) + ":" + dos(valor.getSeconds());
    }
    if (typeof valor === "number" && formatoDe(f, c) === "0") return String(Math.round(valor));
    if (typeof valor === "number") return String(valor).replace(".", ","); // hoja en español
    return String(valor);
  }

  function escribir(f, c, valor) {
    let dato = valor;
    if (dato === undefined || dato === null) dato = "";
    if (typeof dato === "string") {
      if (dato.charAt(0) === "=") throw new Error("Sheets lo convertiría en fórmula: " + dato);
      if (dato.charAt(0) === "'") dato = dato.slice(1);
      else if (formatoDe(f, c) !== "@" && /^\d+([.,]\d+)?$/.test(dato)) dato = Number(dato.replace(",", "."));
    }
    (celdas[f] = celdas[f] || [])[c] = dato;
  }

  const hoja = {
    getName: () => nombre,
    setName: (nuevo) => { nombre = nuevo; return hoja; },
    getSheetId: () => gid,
    getParent: () => libro,
    setColumnWidth(columna, ancho) {
      if (columna < 1 || columna > maxColumnas || !(ancho > 0)) throw new Error("Ancho no válido");
      hoja.anchos[columna] = ancho;
      return hoja;
    },
    hideColumns(columna) { hoja.ocultas.add(columna); return hoja; },
    getMaxRows: () => maxFilas,
    getMaxColumns: () => maxColumnas,
    getLastRow() {
      for (let f = celdas.length - 1; f > 0; f--) if ((celdas[f] || []).some((v) => v !== undefined && v !== "")) return f;
      return 0;
    },
    getLastColumn() {
      return celdas.reduce((mayor, fila) => Math.max(mayor, (fila || []).reduce((m, v, c) => (v !== undefined && v !== "" ? c : m), 0)), 0);
    },
    setFrozenRows(n) { congeladas = n; return hoja; },
    insertRowsAfter(despues, cantidad) {
      if (despues > maxFilas) throw new Error("Fila fuera de la hoja");
      celdas.splice(despues + 1, 0, ...Array.from({ length: cantidad }, () => undefined));
      formatos.splice(despues + 1, 0, ...Array.from({ length: cantidad }, () => [...(formatos[despues] || [])]));
      maxFilas += cantidad;
      return hoja;
    },
    insertColumnsAfter(despues, cantidad) { maxColumnas += cantidad; return hoja; },
    deleteRow(fila) {
      if (fila > maxFilas) throw new Error("Fila fuera de la hoja");
      if (maxFilas - congeladas <= 1) throw new Error("No se pueden borrar todas las filas no congeladas");
      celdas.splice(fila, 1);
      formatos.splice(fila, 1);
      maxFilas -= 1;
      return hoja;
    },
    getRange(fila, columna, altura = 1, ancho = 1) {
      if (fila < 1 || columna < 1 || altura < 1 || ancho < 1) throw new Error("Rango no válido: " + [fila, columna, altura, ancho]);
      if (fila + altura - 1 > maxFilas || columna + ancho - 1 > maxColumnas) throw new Error("Rango fuera de la hoja: " + [fila, columna, altura, ancho]);
      const recorrer = (funcion) => Array.from({ length: altura }, (_, i) => Array.from({ length: ancho }, (_, j) => funcion(fila + i, columna + j, i, j)));
      const rango = {
        getValues: () => { hoja.lecturas += 1; return recorrer(leerCelda); },
        getDisplayValues: () => { hoja.lecturas += 1; return recorrer(mostrar); },
        getValue: () => leerCelda(fila, columna),
        getNumberFormats: () => { hoja.lecturas += 1; return recorrer((f, c) => formatoDe(f, c) || "General"); },
        setNumberFormat(formato) {
          if (hoja.tipada) throw new Error("No se permite en columnas con tipo");
          recorrer((f, c) => { (formatos[f] = formatos[f] || [])[c] = formato; });
          return rango;
        },
        setFontWeight: () => rango,
        getBackground: () => fondos[columna] || "#ffffff",
        setBackground(color) { if (fila === 1) fondos[columna] = color; return rango; },
        setFontColor: () => rango,
        setWrapStrategy: () => rango,
        setValues(valores) {
          if (valores.length !== altura || valores.some((v) => v.length !== ancho)) throw new Error("Las dimensiones no coinciden");
          hoja.escrituras += 1;
          recorrer((f, c, i, j) => escribir(f, c, valores[i][j]));
          return rango;
        },
        setValue(valor) { return rango.setValues([[valor]]); },
        clearContent() {
          hoja.escrituras += 1;
          recorrer((f, c) => { if (celdas[f]) celdas[f][c] = ""; });
          return rango;
        },
        clearFormat() {
          recorrer((f, c) => {
            if (formatos[f]) formatos[f][c] = "";
            if (f === 1) fondos[c] = undefined;
          });
          return rango;
        },
        setNote(texto) { hoja.notas[fila + "," + columna] = texto; return rango; }
      };
      return rango;
    },

    /* Solo para las pruebas */
    lecturas: 0,
    escrituras: 0,
    anchos: {},
    notas: {},
    ocultas: new Set(),
    congeladas: () => congeladas,
    tipada: false, // como una «tabla» de Google con tipos fijos: no deja cambiar formatos
    recortar(filas) { maxFilas = filas; },

    /* Lo que haría una persona con las columnas y las filas */
    moverColumna(titulo, posicion) {
      const desde = hoja.columna(titulo);
      [...celdas, ...formatos, fondos].forEach((lista) => { if (lista) lista.splice(posicion, 0, lista.splice(desde, 1)[0]); });
    },
    borrarColumna(titulo) {
      const cual = hoja.columna(titulo);
      [...celdas, ...formatos, fondos].forEach((lista) => { if (lista) lista.splice(cual, 1); });
    },
    renombrarColumna(antes, ahora) { celdas[1][hoja.columna(antes)] = ahora; },
    vaciarColumna(titulo) { for (let f = 2; f < celdas.length; f++) if (celdas[f]) celdas[f][hoja.columna(titulo)] = ""; },
    agregarFilaArriba(texto) { celdas.splice(1, 0, ["", texto]); formatos.splice(1, 0, []); maxFilas += 1; },
    quitarFilaArriba() { celdas.splice(1, 1); formatos.splice(1, 1); maxFilas -= 1; },
    vaciarFila(fila) { celdas[fila] = []; },
    ordenarAlReves() { const datos = celdas.splice(2); celdas.push(...datos.reverse()); },
    quitarFormatos() { formatos.length = 0; },
    tabla() {
      const titulos = (celdas[1] || []).slice(1);
      return celdas.slice(2, hoja.getLastRow() + 1).map((fila) => Object.fromEntries(titulos.map((t, i) => [t, (fila || [])[i + 1] ?? ""])));
    },
    vista() {
      const ultima = hoja.getLastRow();
      const ancho = hoja.getLastColumn();
      return Array.from({ length: ultima }, (_, i) => Array.from({ length: ancho }, (_, j) => mostrar(i + 1, j + 1)));
    },
    columna: (titulo) => (celdas[1] || []).indexOf(titulo),
    aMano(fila, titulo, valor) { escribir(fila, hoja.columna(titulo), valor); },
    crudo(fila, columna, valor) { (celdas[fila] = celdas[fila] || [])[columna] = valor; },
    copiarFila(origen) { celdas[hoja.getLastRow() + 1] = [...celdas[origen]]; },
    insertarColumna(antesDe, titulo) {
      celdas.forEach((fila) => { if (fila) fila.splice(antesDe, 0, ""); });
      formatos.forEach((fila) => { if (fila) fila.splice(antesDe, 0, ""); });
      fondos.splice(antesDe, 0, "");
      celdas[1][antesDe] = titulo;
      maxColumnas += 1;
    }
  };
  return hoja;
}

/**
 * opciones.codigo: otro texto del script, para comparar versiones.
 * opciones.siigo: un Siigo simulado (siigo-simulado.js) para UrlFetchApp. Sin él, llamar a internet falla.
 * Como en la vida real: el libro nace con "Hoja 1", una pestaña nueva queda junto a la activa
 * y la persona ve la última que se activó desde el editor.
 */
function crearGoogle(opciones = {}) {
  const pestanas = [];
  const propiedades = new Map();
  const cache = new Map();
  let enEditor = false;
  let activa = null;   // la de esta ejecución
  let aLaVista = null; // la que ve la persona
  let idLibro = "1SimuladaSimuladaSimuladaSimulada";
  let siigo = opciones.siigo || null;

  // Reloj del script: avanza con el tiempo real y además con cada pausa (Utilities.sleep) y cada respuesta
  // de Siigo. Así se prueban esperas de minutos sin esperarlas.
  let adelanto = 0;
  const dormidas = [];
  class Reloj extends Date {
    constructor(...datos) { super(...(datos.length ? datos : [Date.now() + adelanto])); }
    static now() { return Date.now() + adelanto; }
  }

  function activar(hoja) {
    activa = hoja;
    if (enEditor) aLaVista = hoja;
  }

  const libro = {
    getId: () => idLibro,
    getName: () => "Mi inventario",
    getSheets: () => [...pestanas],
    getNumSheets: () => pestanas.length,
    getSheetByName: (nombre) => pestanas.find((hoja) => hoja.getName() === nombre) || null,
    insertSheet(nombre, indice = pestanas.indexOf(activa) + 1) {
      if (libro.getSheetByName(nombre)) throw new Error("Ya existe una pestaña llamada " + nombre);
      if (indice < 0 || indice > pestanas.length) throw new Error("Posición no válida: " + indice);
      const hoja = crearHoja(nombre, libro);
      pestanas.splice(indice, 0, hoja);
      activar(hoja);
      return hoja;
    },
    setActiveSheet(hoja) { activar(hoja); return hoja; },
    moveActiveSheet(posicion) {
      if (!activa || posicion < 1 || posicion > pestanas.length) throw new Error("No hay pestaña activa o la posición no es válida");
      pestanas.splice(pestanas.indexOf(activa), 1);
      pestanas.splice(posicion - 1, 0, activa);
    },
    deleteSheet(hoja) {
      if (pestanas.length === 1) throw new Error("No se puede borrar la única pestaña");
      pestanas.splice(pestanas.indexOf(hoja), 1);
      if (activa === hoja) activa = pestanas[0];
      if (aLaVista === hoja) aLaVista = pestanas[0];
    }
  };

  function estrenarLibro() {
    pestanas.length = 0;
    pestanas.push(crearHoja("Hoja 1", libro));
    activa = aLaVista = pestanas[0];
  }
  estrenarLibro();

  const registro = []; // lo que el script escribe en la consola
  const anotar = (...partes) => registro.push(partes.map(String).join(" "));

  const servicios = {
    Date: Reloj,
    console: { log: anotar, warn: anotar, error: anotar },
    SpreadsheetApp: {
      // Documentación de Google: publicado como aplicación web no hay "hoja activa".
      getActiveSpreadsheet: () => (enEditor ? libro : null),
      openById(id) { if (id !== idLibro) throw new Error("No existe la hoja " + id); return libro; },
      WrapStrategy: { CLIP: "CLIP" },
      flush() {}
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => propiedades.get(k) ?? null,
        setProperty: (k, v) => { if (String(v).length > 9000) throw new Error("Propiedad demasiado larga"); propiedades.set(k, String(v)); },
        deleteProperty: (k) => propiedades.delete(k)
      })
    },
    // Como Google: dura como mucho 6 horas y cada valor ocupa hasta 100 KB.
    CacheService: {
      getScriptCache: () => ({
        get: (k) => { const dato = cache.get(k); return dato && dato.vence > Reloj.now() ? dato.valor : null; },
        put: (k, v, segundos = 600) => {
          if (segundos > 21600 || String(v).length > 100000) throw new Error("Caché: valor muy grande o por mucho tiempo");
          cache.set(k, { valor: String(v), vence: Reloj.now() + segundos * 1000 });
        },
        remove: (k) => cache.delete(k)
      })
    },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: "json" }, createTextOutput: (texto) => ({ setMimeType: () => texto }) },
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      sleep(ms) { if (!(ms >= 0)) throw new Error("Pausa no válida"); dormidas.push(ms); adelanto += ms; },
      DigestAlgorithm: { SHA_256: "SHA_256" },
      Charset: { UTF_8: "UTF_8" },
      computeDigest(algoritmo, texto) {
        if (algoritmo !== "SHA_256") throw new Error("Algoritmo no simulado");
        return [...crypto.createHash("sha256").update(String(texto), "utf8").digest()].map((b) => (b > 127 ? b - 256 : b));
      }
    },
    UrlFetchApp: {
      fetchAll(solicitudes) {
        if (!siigo) throw new Error("Exception: Address unavailable: sin internet en las pruebas");
        adelanto += siigo.latencia; // las de una tanda van a la vez
        return solicitudes.map((solicitud) => siigo.responder(solicitud, Reloj.now()));
      },
      fetch(url, parametros) { return servicios.UrlFetchApp.fetchAll([{ url, ...parametros }])[0]; }
    }
  };
  const contexto = vm.createContext({ ...servicios });
  vm.runInContext(opciones.codigo || fs.readFileSync(path.join(__dirname, "..", "apps-script", "Codigo.gs"), "utf8"), contexto);
  return {
    libro,
    contexto,
    inventario: () => libro.getSheetByName("Inventario"),
    eliminados: () => libro.getSheetByName("Eliminados"),
    nombres: () => pestanas.map((hoja) => hoja.getName()),
    /** Lo que ve la persona sin cambiar de pestaña, y lo que ve al cerrar y volver a abrir. */
    seVe: () => aLaVista.getName(),
    alReabrir: () => pestanas[0].getName(),
    /** Publica otro código sobre la misma hoja. */
    publicar(codigo) {
      const otro = vm.createContext({ ...servicios });
      vm.runInContext(codigo, otro);
      this.contexto = otro;
      this.textoPost = (texto) => otro.doPost({ postData: { contents: texto } });
      this.post = (peticion) => JSON.parse(this.textoPost(JSON.stringify(peticion)));
      this.instalar = () => { enEditor = true; try { otro.instalar(); } finally { enEditor = false; } };
    },
    instalar() { enEditor = true; try { contexto.instalar(); } finally { enEditor = false; } },
    /** Ejecuta una función desde el editor de Apps Script, como lo haría la persona. */
    editor(nombre) { enEditor = true; try { return this.contexto[nombre](); } finally { enEditor = false; } },
    get: () => JSON.parse(contexto.doGet()),
    textoPost: (texto) => contexto.doPost({ postData: { contents: texto } }),
    post: (peticion) => JSON.parse(contexto.doPost({ postData: { contents: JSON.stringify(peticion) } })),
    /** Cambia a otra hoja de cálculo vacía. */
    otroLibro() { estrenarLibro(); idLibro = "1OtraOtraOtraOtraOtraOtraOtra"; },

    /* Siigo */
    pestana: (nombre) => libro.getSheetByName(nombre),
    /** Lo que se escribe en Configuración del proyecto → Propiedades del script. */
    propiedades(datos) { Object.entries(datos).forEach(([k, v]) => propiedades.set(k, String(v))); },
    propiedad: (k) => propiedades.get(k) ?? null,
    todasLasPropiedades: () => new Map(propiedades),
    usarSiigo(otro) { siigo = otro; },
    consola: () => [...registro],
    reloj: { avanzar(ms) { adelanto += ms; }, ahora: () => Reloj.now(), dormidas }
  };
}

module.exports = { crearGoogle };
