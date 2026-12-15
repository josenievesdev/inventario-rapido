/*
 * Abrir y armar archivos ZIP: un .xlsx de Excel es un ZIP con XML adentro. Lo justo para llenar la plantilla de Siigo,
 * sin internet ni librerías: comprime y descomprime el propio navegador (CompressionStream).
 */
(function (App) {
  "use strict";

  const FIN = 0x06054b50;     // «PK\5\6»: el final del directorio, al final del archivo
  const CENTRAL = 0x02014b50; // «PK\1\2»: cada archivo en el directorio
  const LOCAL = 0x04034b50;   // «PK\3\4»: cada archivo, antes de sus datos

  const TABLA = (() => {
    const tabla = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      tabla[n] = c >>> 0;
    }
    return tabla;
  })();

  /** La suma de control que el ZIP guarda de cada archivo. */
  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = TABLA[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  async function pasar(bytes, transformador) {
    const flujo = new Blob([bytes]).stream().pipeThrough(transformador);
    return new Uint8Array(await new Response(flujo).arrayBuffer());
  }

  /** ¿Este navegador sabe comprimir? (Chrome, Edge y Safari recientes; la app de escritorio y la de Android, sí.) */
  function disponible() {
    return typeof globalThis.CompressionStream === "function" && typeof globalThis.DecompressionStream === "function";
  }

  /**
   * [{ nombre, datos }] de un ZIP, en su orden. Lanza un error con una frase para la persona si no se puede abrir.
   * Lee el directorio del final, que trae los tamaños correctos aunque el archivo los anote después de los datos.
   */
  async function abrir(bytes) {
    if (bytes.length >= 4 && bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) {
      throw new Error("es un Excel viejo (.xls) o tiene clave: ábrelo en Excel y guárdalo como «Libro de Excel (.xlsx)»");
    }
    const vista = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let fin = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i--) {
      if (vista.getUint32(i, true) === FIN) { fin = i; break; }
    }
    if (fin < 0) throw new Error("no es un archivo de Excel (.xlsx)");
    const cuantos = vista.getUint16(fin + 10, true);
    let p = vista.getUint32(fin + 16, true);
    const nombres = new TextDecoder();
    const archivos = [];
    for (let k = 0; k < cuantos; k++) {
      if (p + 46 > bytes.length || vista.getUint32(p, true) !== CENTRAL) throw new Error("el archivo está dañado");
      const bandera = vista.getUint16(p + 8, true);
      const metodo = vista.getUint16(p + 10, true);
      const comprimido = vista.getUint32(p + 20, true);
      const largoNombre = vista.getUint16(p + 28, true);
      const largoExtra = vista.getUint16(p + 30, true);
      const largoNota = vista.getUint16(p + 32, true);
      const local = vista.getUint32(p + 42, true);
      const nombre = nombres.decode(bytes.subarray(p + 46, p + 46 + largoNombre));
      p += 46 + largoNombre + largoExtra + largoNota;
      if (bandera & 1) throw new Error("el archivo tiene clave: quítasela en Excel y vuelve a intentar");
      if (metodo !== 0 && metodo !== 8) throw new Error("el archivo usa una compresión que esta app no conoce");
      if (vista.getUint32(local, true) !== LOCAL) throw new Error("el archivo está dañado");
      const inicio = local + 30 + vista.getUint16(local + 26, true) + vista.getUint16(local + 28, true);
      const crudo = bytes.subarray(inicio, inicio + comprimido);
      archivos.push({ nombre, datos: metodo === 0 ? crudo.slice() : await pasar(crudo, new DecompressionStream("deflate-raw")) });
    }
    return archivos;
  }

  /** La fecha y la hora como las guarda un ZIP. */
  function fechaDos(cuando) {
    return {
      hora: (cuando.getHours() << 11) | (cuando.getMinutes() << 5) | Math.floor(cuando.getSeconds() / 2),
      dia: ((Math.max(cuando.getFullYear(), 1980) - 1980) << 9) | ((cuando.getMonth() + 1) << 5) | cuando.getDate()
    };
  }

  /** Un ZIP con esos archivos ([{ nombre, datos }]), en ese orden y comprimidos. Devuelve sus bytes. */
  async function armar(archivos, cuando = new Date()) {
    const { hora, dia } = fechaDos(cuando);
    const codificador = new TextEncoder();
    const partes = [];
    const centrales = [];
    let desplazamiento = 0;
    for (const { nombre, datos } of archivos) {
      const nombreBytes = codificador.encode(nombre);
      const carpeta = nombre.endsWith("/");
      const comprimido = carpeta ? new Uint8Array(0) : await pasar(datos, new CompressionStream("deflate-raw"));
      const crc = carpeta ? 0 : crc32(datos);
      const metodo = carpeta ? 0 : 8;
      const encabezado = new Uint8Array(30 + nombreBytes.length);
      const l = new DataView(encabezado.buffer);
      l.setUint32(0, LOCAL, true);
      l.setUint16(4, 20, true);       // versión necesaria: 2.0
      l.setUint16(6, 0x0800, true);   // nombres en UTF-8
      l.setUint16(8, metodo, true);
      l.setUint16(10, hora, true);
      l.setUint16(12, dia, true);
      l.setUint32(14, crc, true);
      l.setUint32(18, comprimido.length, true);
      l.setUint32(22, datos.length, true);
      l.setUint16(26, nombreBytes.length, true);
      encabezado.set(nombreBytes, 30);
      const central = new Uint8Array(46 + nombreBytes.length);
      const c = new DataView(central.buffer);
      c.setUint32(0, CENTRAL, true);
      c.setUint16(4, 20, true);
      c.setUint16(6, 20, true);
      c.setUint16(8, 0x0800, true);
      c.setUint16(10, metodo, true);
      c.setUint16(12, hora, true);
      c.setUint16(14, dia, true);
      c.setUint32(16, crc, true);
      c.setUint32(20, comprimido.length, true);
      c.setUint32(24, datos.length, true);
      c.setUint16(28, nombreBytes.length, true);
      c.setUint32(42, desplazamiento, true);
      central.set(nombreBytes, 46);
      partes.push(encabezado, comprimido);
      centrales.push(central);
      desplazamiento += encabezado.length + comprimido.length;
    }
    const tamanoCentral = centrales.reduce((suma, parte) => suma + parte.length, 0);
    const fin = new Uint8Array(22);
    const f = new DataView(fin.buffer);
    f.setUint32(0, FIN, true);
    f.setUint16(8, archivos.length, true);
    f.setUint16(10, archivos.length, true);
    f.setUint32(12, tamanoCentral, true);
    f.setUint32(16, desplazamiento, true);
    const todo = new Uint8Array(desplazamiento + tamanoCentral + fin.length);
    let p = 0;
    for (const parte of [...partes, ...centrales, fin]) {
      todo.set(parte, p);
      p += parte.length;
    }
    return todo;
  }

  App.zip = { abrir, armar, crc32, disponible };
})(globalThis.App = globalThis.App || {});
