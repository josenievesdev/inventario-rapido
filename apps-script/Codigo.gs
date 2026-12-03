/**
 * INVENTARIO RÁPIDO: conexión con Google Sheets.
 *
 * 1. Abre tu hoja de cálculo > Extensiones > Apps Script.
 * 2. Borra lo que haya, pega todo este archivo y guarda.
 * 3. Elige la función "instalar", pulsa Ejecutar y acepta los permisos.
 * 4. Implementar > Nueva implementación > Aplicación web.
 *    Ejecutar como: Yo. Quién tiene acceso: Cualquier usuario.
 * 5. Copia la URL que termina en /exec y pégala en la aplicación.
 *
 * Siigo (opcional, solo lectura): pasos en «Conectar con Siigo» de LEEME.md.
 */

// ===================================================================== Configuración

/** Opcional. Déjalo vacío si abriste este script desde tu hoja. Si no, pega aquí el ID o el enlace de la hoja. */
const ID_HOJA = "";

const VERSION = 1;
const TABLA = "Inventario";
const PAPELERA = "Eliminados";
const MAXIMO_POR_ENVIO = 200;

/**
 * Una columna por dato y un producto por fila: Power BI la lee sin normalizar nada.
 * Las columnas se ubican por su título, así que se pueden mover en la hoja o agregar otras.
 */
const COLUMNAS = [
  { clave: "codigo", titulo: "Código", tipo: "texto", maximo: 20, obligatorio: true, ancho: 80 },
  { clave: "nombre", titulo: "Producto", tipo: "texto", maximo: 120, obligatorio: true, ancho: 320 },
  { clave: "siigo", titulo: "Código Siigo", tipo: "texto", maximo: 30, ancho: 110 }, // el producto de Siigo con el que se compara
  { clave: "sku", titulo: "SKU", tipo: "texto", maximo: 60, ancho: 160 },
  { clave: "precioCompra", titulo: "Precio compra", tipo: "decimal", ancho: 120 },
  { clave: "precioVenta", titulo: "Precio venta", tipo: "decimal", ancho: 120 },
  // Con decimales (metros de cable). Antes era entero: donde quedó ese formato, 28,5 se vería 29 (ver darFormatos).
  { clave: "stock", titulo: "Stock contado", tipo: "decimal", obligatorio: true, ancho: 120, formatoAntes: "0" },
  { clave: "registrado", titulo: "Fecha registro", tipo: "fecha", ancho: 150 },
  { clave: "actualizado", titulo: "Última actualización", tipo: "fecha", ancho: 160 },
  { clave: "id", titulo: "ID", tipo: "texto", maximo: 80, obligatorio: true, ancho: 110 }
];

/** Números sin signo $ ni separadores y fechas año-mes-día: se leen igual en cualquier idioma. */
const FORMATOS = { texto: "@", entero: "0", fecha: "yyyy-mm-dd hh:mm:ss" };
const COLOR_TITULO = "#16233f";

// ===================================================================== Se ejecuta a mano una vez

function instalar() {
  const libro = idDeHoja(ID_HOJA) ? SpreadsheetApp.openById(idDeHoja(ID_HOJA)) : SpreadsheetApp.getActiveSpreadsheet();
  if (!libro) {
    throw new Error("Abre este script desde tu hoja (Extensiones > Apps Script) o escribe ID_HOJA.");
  }
  // Publicado como aplicación web no existe una "hoja activa": por eso se recuerda su ID.
  PropertiesService.getScriptProperties().setProperty("ID_HOJA", libro.getId());
  const tabla = abrirTabla(libro, TABLA);
  COLUMNAS.forEach(function (columna) {
    const posicion = tabla.posicion[columna.clave];
    if (tabla.hoja.getRange(1, posicion).getBackground() === "#ffffff") { // sin arreglar todavía
      vestirColumna(tabla.hoja, posicion, columna);
    }
  });
  tabla.hoja.hideColumns(tabla.posicion.id); // la usa la aplicación; oculta no estorba ni se borra sin querer
  retirarPapeleraVacia(libro);
  // De primera: es la pestaña que Google muestra al abrir la hoja.
  libro.setActiveSheet(tabla.hoja);
  libro.moveActiveSheet(1);
  console.log('Listo. Tus productos quedarán en la pestaña "' + TABLA + '" de "' + libro.getName() + '". Ahora publica: Implementar > Nueva implementación.');
}

// ===================================================================== Aplicación web

/** Para comprobar: abre la URL /exec en el navegador. Debe mostrar "ok": true. */
function doGet() {
  return responder(function () {
    const libro = abrirLibro();
    return { mensaje: "Conexión activa", hoja: libro.getName(), enlace: enlaceDe(libro) };
  });
}

function doPost(e) {
  return responder(function () {
    if (!e || !e.postData || !e.postData.contents) {
      throw new Error("La petición llegó vacía.");
    }
    const peticion = JSON.parse(e.postData.contents);
    const acciones = { probar: probar, guardar: guardar, leer: leer, siigo: siigoLeer, siigoActualizar: siigoActualizar };
    const accion = Object.prototype.hasOwnProperty.call(acciones, peticion.accion) ? acciones[peticion.accion] : null;
    if (!accion) {
      throw new Error("Acción desconocida.");
    }
    const ejecutar = function () {
      const libro = abrirLibro();
      const respuesta = accion(libro, peticion);
      return Object.assign({ hoja: libro.getName(), enlace: enlaceDe(libro), columnas: clavesDeColumnas() }, respuesta);
    };
    // Descargar de Siigo tarda minutos: toma el candado solo al escribir, para no frenar el conteo.
    return accion === siigoActualizar ? ejecutar() : conCandado(ejecutar);
  });
}

function probar(libro) {
  abrirTabla(libro, TABLA);
  return {};
}

/** Escribe productos nuevos o cambiados y mueve los borrados a la papelera. */
function guardar(libro, peticion) {
  const productos = revisarLista(peticion.productos);
  const borrar = revisarLista(peticion.borrar);
  const tabla = abrirTabla(libro, TABLA);
  const resultados = borrar.map(function (id) { return { id: id, ok: true }; });

  if (borrar.length) {
    moverAPapelera(libro, tabla, borrar);
  }

  const claves = leerClaves(tabla);
  const borrados = leerClaves(abrirPapelera(libro));
  let siguiente = Math.max(claves.mayor, borrados.mayor) + 1;
  const nuevos = [];
  const recibidos = new Set();

  productos.forEach(function (dato) {
    const id = dato && typeof dato.id === "string" ? dato.id : "";
    try {
      const producto = validar(dato);
      if (recibidos.has(id)) {
        throw new Error("La misma fila llegó dos veces.");
      }
      recibidos.add(id);
      if (!claves.filas.has(id) && borrados.filas.has(id)) {
        resultados.push({ id: id, ok: false, borrado: true });
        return;
      }
      const codigoEnHoja = claves.codigoDe.get(id);
      if (codigoEnHoja) {
        producto.codigo = codigoEnHoja; // el código asignado no cambia
      } else {
        if (!/^\d{4,}$/.test(producto.codigo) || claves.codigos.has(producto.codigo) || borrados.codigos.has(producto.codigo)) {
          producto.codigo = formatoCodigo(siguiente);
        }
        siguiente = Math.max(siguiente, numeroDeCodigo(producto.codigo) + 1);
        claves.codigos.add(producto.codigo);
      }
      if (!claves.filas.has(id)) {
        nuevos.push(producto);
      } else {
        actualizarFila(tabla, claves.filas.get(id), producto, dato.cambios);
        if (!codigoEnHoja) { // alguien lo había borrado en la hoja: se devuelve
          escribirFilas(tabla, claves.filas.get(id), [producto], ["codigo"]);
        }
      }
      resultados.push({ id: id, ok: true, codigo: producto.codigo });
    } catch (error) {
      resultados.push({ id: id, ok: false, error: textoDeError(error) });
    }
  });

  if (nuevos.length) {
    escribirFilas(tabla, claves.ultima + 1, nuevos, clavesDeColumnas());
  }
  return { resultados: resultados, siguiente: siguiente };
}

/** Devuelve toda la tabla. Completa el código y el ID de las filas escritas a mano en la hoja. */
function leer(libro) {
  const tabla = abrirTabla(libro, TABLA);
  const borrados = leerClaves(abrirPapelera(libro));
  const filas = leerFilas(tabla, 2, tabla.hoja.getLastRow() - 1);
  const productos = [];
  const problemas = [];
  const ids = new Set();
  const codigos = new Set();
  let siguiente = borrados.mayor + 1;
  filas.forEach(function (fila) { siguiente = Math.max(siguiente, numeroDeCodigo(fila.datos.codigo) + 1); });

  filas.forEach(function (fila) {
    const datos = fila.datos;
    if (!datos.nombre) {
      problemas.push({ id: datos.id, fila: fila.numero, motivo: "falta el nombre del producto" });
      return;
    }
    const arreglos = [];
    const copiada = ids.has(datos.id);
    if (!datos.id || copiada) { // escrita a mano, o copiada y pegada de otra fila
      datos.id = Utilities.getUuid();
      arreglos.push("id");
      if (copiada || !(datos.registrado instanceof Date)) {
        datos.registrado = new Date();
        arreglos.push("registrado");
      }
    }
    const esNueva = arreglos.length > 0;
    let motivo = "";
    if (esNueva && (!datos.codigo || codigos.has(datos.codigo))) {
      datos.codigo = formatoCodigo(siguiente);
      siguiente += 1;
      arreglos.push("codigo");
    } else if (!datos.codigo) {
      motivo = "falta el código"; // no se inventa otro: la aplicación sabe cuál era
    } else if (codigos.has(datos.codigo)) {
      motivo = "el código " + datos.codigo + " está repetido";
    } else if (datos.codigo !== fila.codigoEscrito) {
      arreglos.push("codigo");
    }
    ids.add(datos.id);
    codigos.add(datos.codigo);
    if (arreglos.length) {
      escribirFilas(tabla, fila.numero, [datos], arreglos);
    }
    motivo = motivo || motivoDeProblema(datos);
    if (motivo) {
      problemas.push({ id: datos.id, fila: fila.numero, motivo: motivo });
    } else {
      productos.push(paraEnviar(datos));
    }
  });

  return { productos: productos, problemas: problemas, borrados: Array.from(borrados.filas.keys()), siguiente: siguiente };
}

// ===================================================================== Tabla

function abrirLibro() {
  const id = idDeHoja(ID_HOJA) || PropertiesService.getScriptProperties().getProperty("ID_HOJA");
  if (!id) {
    throw new Error('Falta un paso: en el editor de Apps Script ejecuta una vez la función "instalar".');
  }
  return SpreadsheetApp.openById(id);
}

/** Enlace directo a una pestaña; si no se dice cuál, a la de los productos. */
function enlaceDe(libro, pestana) {
  const hoja = pestana || libro.getSheetByName(TABLA);
  return "https://docs.google.com/spreadsheets/d/" + libro.getId() + "/edit" + (hoja ? "#gid=" + hoja.getSheetId() : "");
}

/** Dice en qué columna está cada dato, según los títulos de la primera fila. */
function ubicarColumnas(hoja) {
  const escritos = hoja.getLastRow() === 0 ? [] : hoja.getRange(1, 1, 1, hoja.getLastColumn()).getDisplayValues()[0];
  const titulos = escritos.map(comparable);
  const posicion = {};
  const repetidas = [];
  COLUMNAS.forEach(function (columna) {
    const indice = titulos.indexOf(comparable(columna.titulo));
    if (indice >= 0) {
      posicion[columna.clave] = indice + 1;
      if (titulos.lastIndexOf(comparable(columna.titulo)) !== indice) {
        repetidas.push(columna.titulo);
      }
    }
  });
  const usadas = Object.keys(posicion).map(function (clave) { return posicion[clave]; });
  const propias = escritos
    .map(function (titulo, i) { return { titulo: titulo.trim() || "Columna " + (i + 1), posicion: i + 1 }; })
    .filter(function (columna) { return usadas.indexOf(columna.posicion) < 0; });
  return {
    posicion: posicion, cantidad: titulos.length, repetidas: repetidas,
    propias: propias, // las que agregó la persona: la aplicación no las toca
    esNuestra: Boolean(posicion.codigo && posicion.id)
  };
}

/** Abre la pestaña y ubica sus columnas por título. Si no existe, la crea. */
function abrirTabla(libro, nombre) {
  let hoja = libro.getSheetByName(nombre);
  if (!hoja) {
    // "Inventario" de primera, para que sea lo que se ve al abrir; "Eliminados" al final.
    hoja = libro.insertSheet(nombre, nombre === TABLA ? 0 : libro.getNumSheets());
  }
  const ubicacion = ubicarColumnas(hoja);
  const posicion = ubicacion.posicion;
  const conocidas = nombre === TABLA ? columnasConocidas(hoja) : [];
  revisarTitulos(nombre, ubicacion, conocidas);

  const faltan = COLUMNAS.filter(function (columna) { return !posicion[columna.clave]; });
  if (faltan.length) {
    const primera = ubicacion.cantidad + 1;
    asegurarTamano(hoja, 2, primera + faltan.length - 1);
    hoja.getRange(1, primera, 1, faltan.length).setValues([faltan.map(function (columna) { return columna.titulo; })]);
    faltan.forEach(function (columna, i) {
      posicion[columna.clave] = primera + i;
      vestirColumna(hoja, primera + i, columna);
    });
    hoja.setFrozenRows(1);
  }
  if (nombre === TABLA) {
    recordarColumnas(hoja, conocidas);
  }
  return { hoja: hoja, posicion: posicion, propias: ubicacion.propias };
}

/**
 * Se detiene si alguien borró o renombró una columna. Crear otra vacía partiría los datos en dos
 * y la aplicación se quedaría sin los que ya tenía.
 */
function revisarTitulos(nombre, ubicacion, conocidas) {
  if (!ubicacion.cantidad) {
    return; // pestaña vacía
  }
  const perdidas = COLUMNAS.filter(function (columna) {
    return conocidas.indexOf(columna.clave) >= 0 && !ubicacion.posicion[columna.clave];
  });
  if (perdidas.length && !Object.keys(ubicacion.posicion).length) {
    throw new Error("No encuentro los títulos en la fila 1 de la pestaña «" + nombre + "». Si agregaste una fila encima o los borraste, deshazlo con Ctrl+Z en la hoja.");
  }
  if (perdidas.length) {
    const titulos = perdidas.map(function (columna) { return "«" + columna.titulo + "»"; }).join(", ");
    throw new Error("En la pestaña «" + nombre + "» falta la columna " + titulos + ". Si le cambiaste el nombre, vuelve a ponérselo; si la borraste, deshazlo con Ctrl+Z en la hoja.");
  }
  if (!ubicacion.esNuestra) {
    throw new Error("La pestaña «" + nombre + "» ya existe con otros datos. Cámbiale el nombre y se creará una nueva.");
  }
  if (ubicacion.repetidas.length) {
    throw new Error("En la pestaña «" + nombre + "» la columna «" + ubicacion.repetidas[0] + "» está repetida. Cambia el nombre de una de las dos.");
  }
}

/** Columnas que ya existieron en esta pestaña: si una falta, no es nueva, alguien la quitó. */
function columnasConocidas(hoja) {
  const texto = PropertiesService.getScriptProperties().getProperty(propiedadDe(hoja));
  return texto ? JSON.parse(texto) : [];
}

function recordarColumnas(hoja, conocidas) {
  const actuales = clavesDeColumnas();
  if (actuales.some(function (clave) { return conocidas.indexOf(clave) < 0; })) {
    PropertiesService.getScriptProperties().setProperty(propiedadDe(hoja), JSON.stringify(actuales));
  }
}

function propiedadDe(hoja) {
  return "COLUMNAS/" + hoja.getParent().getId() + "/" + hoja.getSheetId();
}

/** Título visible, ancho cómodo y formato del dato. */
function vestirColumna(hoja, posicion, columna) {
  asegurarTamano(hoja, 2, posicion);
  hoja.setColumnWidth(posicion, columna.ancho || 140);
  hoja.getRange(1, posicion).setFontWeight("bold").setBackground(COLOR_TITULO).setFontColor("#ffffff");
  if (FORMATOS[columna.tipo]) {
    ponerFormato(hoja.getRange(2, posicion, hoja.getMaxRows() - 1, 1), FORMATOS[columna.tipo]);
  }
}

/** Si la hoja no permite cambiar el formato, no es motivo para dejar de guardar. */
function ponerFormato(rango, formato) {
  try {
    rango.setNumberFormat(formato);
    SpreadsheetApp.flush(); // el error, si lo hay, sale aquí y no al guardar
  } catch (error) {
    console.warn("Formato no permitido: " + textoDeError(error));
  }
}

/** La papelera solo existe si ya se borró algo: vacía se confunde con la tabla. */
function abrirPapelera(libro) {
  return libro.getSheetByName(PAPELERA) ? abrirTabla(libro, PAPELERA) : null;
}

/** Quita la papelera vacía que creaban versiones anteriores. Si tiene datos, no la toca. */
function retirarPapeleraVacia(libro) {
  const hoja = libro.getSheetByName(PAPELERA);
  if (hoja && hoja.getLastRow() === 1 && ubicarColumnas(hoja).esNuestra) {
    libro.deleteSheet(hoja);
  }
}

/** Lee solo lo necesario para saber dónde está cada producto. */
function leerClaves(tabla) {
  const claves = { filas: new Map(), codigos: new Set(), codigoDe: new Map(), mayor: -1, ultima: 1 };
  const cantidad = tabla ? tabla.hoja.getLastRow() - 1 : 0;
  if (cantidad < 1) {
    return claves;
  }
  const columna = function (clave) {
    return tabla.hoja.getRange(2, tabla.posicion[clave], cantidad, 1).getDisplayValues().map(function (fila) { return fila[0].trim(); });
  };
  const ids = columna("id");
  const codigos = columna("codigo").map(normalizarCodigo);
  const nombres = columna("nombre");
  for (let i = 0; i < cantidad; i++) {
    if (ids[i] || codigos[i] || nombres[i]) {
      claves.ultima = i + 2;
    }
    if (codigos[i]) {
      claves.codigos.add(codigos[i]);
      claves.mayor = Math.max(claves.mayor, numeroDeCodigo(codigos[i]));
    }
    if (ids[i] && !claves.filas.has(ids[i])) {
      claves.filas.set(ids[i], i + 2);
      claves.codigoDe.set(ids[i], codigos[i]);
    }
  }
  return claves;
}

/** Lee las filas con datos. Los textos se leen como se ven, para conservar los ceros. */
function leerFilas(tabla, primera, cantidad) {
  if (cantidad < 1) {
    return [];
  }
  const ancho = Math.max.apply(null, COLUMNAS.map(function (columna) { return tabla.posicion[columna.clave]; }));
  const rango = tabla.hoja.getRange(primera, 1, cantidad, ancho);
  const valores = rango.getValues();
  const vistos = rango.getDisplayValues();
  const filas = [];
  valores.forEach(function (fila, i) {
    const datos = {};
    COLUMNAS.forEach(function (columna) {
      const j = tabla.posicion[columna.clave] - 1;
      datos[columna.clave] = columna.tipo === "texto" ? vistos[i][j].trim() : fila[j];
    });
    const codigoEscrito = datos.codigo;
    datos.codigo = normalizarCodigo(codigoEscrito);
    const conDatos = COLUMNAS.some(function (columna) { return datos[columna.clave] !== ""; });
    if (conDatos) {
      filas.push({ numero: primera + i, datos: datos, codigoEscrito: codigoEscrito });
    }
  });
  return filas;
}

function actualizarFila(tabla, fila, producto, cambios) {
  const editables = clavesDeColumnas().filter(function (clave) { return clave !== "id" && clave !== "codigo" && clave !== "registrado"; });
  const claves = Array.isArray(cambios) ? editables.filter(function (clave) { return cambios.indexOf(clave) >= 0; }) : editables;
  if (!claves.length) {
    return;
  }
  if (claves.indexOf("actualizado") < 0) {
    claves.push("actualizado");
  }
  escribirFilas(tabla, fila, [producto], claves);
}

/** Escribe registros seguidos. Las columnas que están juntas se escriben en un solo bloque. */
function escribirFilas(tabla, primeraFila, registros, claves) {
  const columnas = COLUMNAS
    .filter(function (columna) { return claves.indexOf(columna.clave) >= 0; })
    .sort(function (a, b) { return tabla.posicion[a.clave] - tabla.posicion[b.clave]; });
  asegurarTamano(tabla.hoja, primeraFila + registros.length - 1, 1);

  let bloque = [];
  columnas.forEach(function (columna, i) {
    bloque.push(columna);
    const siguiente = columnas[i + 1];
    if (!siguiente || tabla.posicion[siguiente.clave] !== tabla.posicion[columna.clave] + 1) {
      const actual = bloque;
      const inicio = tabla.posicion[actual[0].clave];
      darFormatos(tabla.hoja, primeraFila, registros.length, inicio, actual);
      tabla.hoja
        .getRange(primeraFila, inicio, registros.length, actual.length)
        .setValues(registros.map(function (registro) {
          return actual.map(function (c) { return sinFormula(registro[c.clave]); });
        }));
      bloque = [];
    }
  });
}

/** El formato va antes que el valor: así "0001" se queda como texto. Solo se pone donde falta. */
function darFormatos(hoja, fila, cantidad, inicio, columnas) {
  const actuales = hoja.getRange(fila, inicio, cantidad, columnas.length).getNumberFormats();
  columnas.forEach(function (columna, j) {
    const formato = FORMATOS[columna.tipo];
    if (formato && actuales.some(function (formatos) { return formatos[j] !== formato; })) {
      ponerFormato(hoja.getRange(fila, inicio + j, cantidad, 1), formato);
    } else if (columna.formatoAntes && actuales.some(function (formatos) { return formatos[j] === columna.formatoAntes; })) {
      ponerFormato(hoja.getRange(fila, inicio + j, cantidad, 1), "General"); // automático: muestra los decimales que tenga
    }
  });
}

/** Copia a la papelera antes de quitar, para no perder nada si algo falla. */
function moverAPapelera(libro, tabla, ids) {
  const ubicacion = leerClaves(tabla).filas;
  const numeros = Array.from(new Set(ids))
    .filter(function (id) { return ubicacion.has(id); })
    .map(function (id) { return ubicacion.get(id); })
    .sort(function (a, b) { return b - a; }); // de abajo hacia arriba: borrar una no mueve las que faltan
  if (!numeros.length) {
    return;
  }
  const ahora = new Date();
  const registros = numeros.map(function (numero) {
    return Object.assign(leerFilas(tabla, numero, 1)[0].datos, { actualizado: ahora });
  });
  const papelera = abrirTabla(libro, PAPELERA);
  const destino = leerClaves(papelera).ultima + 1;
  escribirFilas(papelera, destino, registros, clavesDeColumnas());
  copiarColumnasPropias(tabla, numeros, papelera, destino);
  SpreadsheetApp.flush();
  numeros.forEach(function (numero) {
    asegurarTamano(tabla.hoja, 3, 1); // Sheets no deja borrar la última fila libre
    tabla.hoja.deleteRow(numero);
  });
}

/** Las columnas que agregó la persona también se conservan al borrar un producto. */
function copiarColumnasPropias(tabla, numeros, papelera, destino) {
  tabla.propias.forEach(function (columna) {
    const valores = numeros.map(function (numero) { return [sinFormula(tabla.hoja.getRange(numero, columna.posicion).getValue())]; });
    if (valores.every(function (valor) { return valor[0] === ""; })) {
      return;
    }
    const igual = papelera.propias.filter(function (otra) { return comparable(otra.titulo) === comparable(columna.titulo); })[0];
    const posicion = igual ? igual.posicion : papelera.hoja.getLastColumn() + 1;
    if (!igual) {
      asegurarTamano(papelera.hoja, 1, posicion);
      papelera.hoja.getRange(1, posicion).setValue(sinFormula(columna.titulo));
    }
    papelera.hoja.getRange(destino, posicion, valores.length, 1).setValues(valores);
  });
}

function asegurarTamano(hoja, filas, columnas) {
  const maximoFilas = hoja.getMaxRows();
  if (filas > maximoFilas) {
    hoja.insertRowsAfter(maximoFilas, filas - maximoFilas + 50);
  }
  const maximoColumnas = hoja.getMaxColumns();
  if (columnas > maximoColumnas) {
    hoja.insertColumnsAfter(maximoColumnas, columnas - maximoColumnas);
  }
}

// ===================================================================== Validación

function validar(dato) {
  if (!dato || typeof dato !== "object") {
    throw new Error("El producto no tiene un formato válido.");
  }
  const producto = {};
  COLUMNAS.forEach(function (columna) { producto[columna.clave] = convertir(columna, dato[columna.clave]); });
  if (!/^[\w-]{8,80}$/.test(producto.id)) {
    throw new Error("El ID del producto no es válido.");
  }
  return producto;
}

function convertir(columna, valor) {
  if (columna.tipo === "fecha") {
    const fecha = new Date(valor);
    return valor && !isNaN(fecha.getTime()) ? fecha : new Date();
  }
  const vacio = valor === null || valor === undefined || valor === "";
  if (vacio) {
    if (columna.obligatorio) {
      throw new Error("Falta: " + columna.titulo + ".");
    }
    return "";
  }
  if (columna.tipo === "texto") {
    if (typeof valor !== "string") {
      throw new Error(columna.titulo + " debe ser texto.");
    }
    const texto = valor.replace(/\s+/g, " ").trim().slice(0, columna.maximo);
    if (texto.charAt(0) === "=") {
      throw new Error(columna.titulo + " no puede empezar con el signo =.");
    }
    if (columna.obligatorio && !texto) {
      throw new Error("Falta: " + columna.titulo + ".");
    }
    return texto;
  }
  if (!esNumeroValido(columna, valor)) {
    throw new Error(columna.titulo + " debe ser un número " + (columna.tipo === "entero" ? "entero " : "") + "de cero en adelante.");
  }
  return valor;
}

function esNumeroValido(columna, valor) {
  return typeof valor === "number" && isFinite(valor) && valor >= 0 && (columna.tipo !== "entero" || Math.floor(valor) === valor);
}

/** Explica qué está mal en una fila escrita a mano en la hoja, o devuelve "". */
function motivoDeProblema(datos) {
  for (let i = 0; i < COLUMNAS.length; i++) {
    const columna = COLUMNAS[i];
    const valor = datos[columna.clave];
    if (columna.tipo !== "decimal" && columna.tipo !== "entero") {
      continue;
    }
    if (valor === "") {
      if (columna.obligatorio) {
        return "falta " + columna.titulo;
      }
    } else if (!esNumeroValido(columna, valor)) {
      return columna.titulo + " no es un número válido";
    }
  }
  return "";
}

function revisarLista(valor) {
  const lista = valor || [];
  if (!Array.isArray(lista) || lista.length > MAXIMO_POR_ENVIO) {
    throw new Error("El envío no es válido (máximo " + MAXIMO_POR_ENVIO + " por vez).");
  }
  return lista;
}

// ===================================================================== Utilidades

function paraEnviar(datos) {
  const producto = {};
  COLUMNAS.forEach(function (columna) {
    const valor = datos[columna.clave];
    if (columna.tipo === "fecha") {
      producto[columna.clave] = valor instanceof Date && !isNaN(valor.getTime()) ? valor.toISOString() : "";
    } else if (columna.tipo === "texto") {
      producto[columna.clave] = valor;
    } else {
      producto[columna.clave] = valor === "" ? null : valor;
    }
  });
  return producto;
}

function clavesDeColumnas() {
  return COLUMNAS.map(function (columna) { return columna.clave; });
}

function formatoCodigo(numero) {
  return String(numero).padStart(4, "0");
}

function normalizarCodigo(codigo) {
  return /^\d+$/.test(codigo) ? formatoCodigo(Number(codigo)) : codigo;
}

function numeroDeCodigo(codigo) {
  return /^\d+$/.test(codigo) ? Number(codigo) : -1;
}

/** Sheets convierte en fórmula todo texto que empiece por "=". */
function sinFormula(valor) {
  return typeof valor === "string" && valor.charAt(0) === "=" ? "'" + valor : valor;
}

function comparable(texto) {
  return String(texto).normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
}

function idDeHoja(texto) {
  const limpio = String(texto || "").trim();
  const enlace = limpio.match(/\/d\/([A-Za-z0-9_-]{20,})/);
  if (enlace) {
    return enlace[1];
  }
  return /^[A-Za-z0-9_-]{20,}$/.test(limpio) ? limpio : "";
}

/** Evita que dos envíos escriban a la vez. */
function conCandado(accion) {
  const candado = LockService.getScriptLock();
  if (!candado.tryLock(20000)) {
    throw new Error("La hoja está ocupada. Se intentará de nuevo.");
  }
  try {
    const resultado = accion();
    SpreadsheetApp.flush();
    return resultado;
  } finally {
    candado.releaseLock();
  }
}

function responder(accion) {
  let salida;
  try {
    salida = Object.assign({ ok: true, version: VERSION }, accion());
  } catch (error) {
    console.error(error);
    salida = { ok: false, version: VERSION, error: textoDeError(error) };
  }
  return ContentService.createTextOutput(JSON.stringify(salida)).setMimeType(ContentService.MimeType.JSON);
}

function textoDeError(error) {
  return String(error && error.message ? error.message : error);
}

// ===================================================================== Siigo (solo lectura)

/*
 * Copia el catálogo de Siigo en la pestaña «Siigo»: un producto por fila, una columna por bodega
 * y una por lista de precios. SOLO LEE: a Siigo se le pide el token y consultas GET, y
 * enviarASiigo() bloquea cualquier otra cosa. La pestaña «Inventario» no se toca.
 *
 * La llave va en Configuración del proyecto → Propiedades del script: SIIGO_USUARIO,
 * SIIGO_ACCESS_KEY y SIIGO_PARTNER_ID. Nunca en este archivo, en la hoja ni en la aplicación.
 */

const SIIGO = {
  url: "https://api.siigo.com",
  pestana: "Siigo",
  porPagina: 100,          // lo máximo que entrega Siigo por página
  porLote: 4,              // páginas que se piden a la vez
  porMinuto: 60,           // Siigo permite 100 por minuto a toda la empresa: queda espacio para lo demás
  esperas: [5, 15, 30],    // segundos entre reintentos, si Siigo pide ir más despacio (429) o falla un momento
  limite: 240,             // segundos para descargar; escribir toma unos más y Google detiene el script a los 360
  minutosTrasDescarga: 10, // desde la aplicación, entre una actualización y la siguiente
  minutosTrasFalla: 1,
  minutosDescargando: 7    // una descarga que no avisó que terminó se da por terminada pasado este tiempo
};

/** Las únicas rutas que se consultan: /v1/products, /v1/warehouses… */
const RUTA_SIIGO = /^\/v1\/[a-z0-9-]+(?:\/[A-Za-z0-9_-]+)*$/;
const TIPOS_SIIGO = { Product: "Producto", Service: "Servicio", ConsumerGood: "Bien de consumo" };
const FORMATOS_SIIGO = { texto: FORMATOS.texto, fecha: FORMATOS.fecha }; // los números quedan en formato automático
const NOMBRES_HTTP = {
  400: "datos no válidos", 401: "sin autorización", 403: "sin permiso", 404: "no existe", 408: "Siigo tardó demasiado",
  429: "demasiadas peticiones", 500: "error de Siigo", 502: "Siigo no está disponible", 503: "Siigo no está disponible", 504: "Siigo tardó demasiado"
};
const FALTA_AUTORIZAR = "Falta autorizar la conexión con Siigo: en Apps Script elige la función «probarSiigo», pulsa Ejecutar y acepta el permiso. Después publica una nueva versión.";

// --------------------------------------------------------------------- Se ejecutan desde el editor o la hoja

/** Ejecútala una vez desde el editor: pide el permiso para conectarse a Siigo y comprueba la llave. No escribe nada. */
function probarSiigo() {
  const sesion = abrirSesionSiigo(credencialesSiigo());
  const bodegas = comoListaSiigo(consultarSiigo(sesion, [{ ruta: "/v1/warehouses" }])[0]);
  const pagina = consultarSiigo(sesion, [{ ruta: "/v1/products", parametros: { page: 1, page_size: 1 } }])[0];
  const total = pagina && pagina.pagination ? Number(pagina.pagination.total_results) : NaN;
  const resumen = {
    bodegas: bodegas.map(function (bodega) { return String(bodega.name || bodega.id); }),
    productos: isFinite(total) ? total : null,
    peticiones: sesion.peticiones
  };
  console.log("Siigo responde. Bodegas: " + (resumen.bodegas.join(", ") || "ninguna") + ". Productos: " + resumen.productos +
    ". Peticiones: " + resumen.peticiones + ". Ahora publica una nueva versión (Implementar → Gestionar implementaciones).");
  return resumen;
}

/** Descarga el catálogo a la pestaña «Siigo». Para el editor, el menú de la hoja o un activador diario. */
function actualizarSiigo() {
  const resumen = actualizarCatalogo(abrirLibro(), false);
  console.log("Listo: " + resumen.productos + " productos en la pestaña «" + SIIGO.pestana + "» (" + resumen.peticiones + " peticiones, " + resumen.segundos + " s).");
  return resumen;
}

/** Agrega el menú «Siigo» al abrir la hoja. */
function onOpen() {
  SpreadsheetApp.getUi().createMenu("Siigo").addItem("Actualizar ahora", "actualizarSiigoDesdeMenu").addToUi();
}

function actualizarSiigoDesdeMenu() {
  const ui = SpreadsheetApp.getUi();
  try {
    SpreadsheetApp.getActiveSpreadsheet().toast("Descargando de Siigo: tarda uno o dos minutos.", "Siigo", 20);
    const resumen = actualizarSiigo();
    ui.alert("Siigo", "Listo: " + resumen.productos + " productos en la pestaña «" + SIIGO.pestana + "».", ui.ButtonSet.OK);
  } catch (error) {
    ui.alert("Siigo", textoDeError(error), ui.ButtonSet.OK);
  }
}

// --------------------------------------------------------------------- Lo que pide la aplicación

/** Entrega el catálogo de la pestaña «Siigo». No llama a Siigo. Si la aplicación ya tiene esa copia, no la repite. */
function siigoLeer(libro, peticion) {
  const hoja = pestanaSiigo(libro);
  const ultima = leerUltimaSiigo(libro);
  if (!hoja || !ultima) {
    return { siigo: null };
  }
  const resumen = { fecha: ultima.fecha, productos: ultima.productos, enlace: enlaceDe(libro, hoja) };
  if (peticion.fecha === ultima.fecha) {
    return { siigo: Object.assign(resumen, { sinCambios: true }) };
  }
  const ancho = hoja.getLastColumn();
  const cantidad = hoja.getLastRow() - 1;
  const titulos = ancho ? hoja.getRange(1, 1, 1, ancho).getDisplayValues()[0].map(comparable) : [];
  const columnas = ultima.columnas
    .map(function (columna) { return Object.assign({ posicion: titulos.indexOf(comparable(columna.titulo)) }, columna); })
    .filter(function (columna) { return columna.posicion >= 0; });
  const rango = cantidad > 0 ? hoja.getRange(2, 1, cantidad, ancho) : null;
  const valores = rango ? rango.getValues() : [];
  const vistos = rango ? rango.getDisplayValues() : []; // los textos como se ven: conservan los ceros
  const filas = [];
  valores.forEach(function (fila, i) {
    const datos = columnas.map(function (columna) { return celdaSiigo(columna.tipo, fila[columna.posicion], vistos[i][columna.posicion]); });
    if (datos.some(function (valor) { return valor !== "" && valor !== null; })) {
      filas.push(datos);
    }
  });
  return {
    siigo: Object.assign(resumen, {
      columnas: columnas.map(function (columna) { return { clave: columna.clave, titulo: columna.titulo, tipo: columna.tipo, nombre: columna.nombre || "" }; }),
      filas: filas
    })
  };
}

/** Descarga de Siigo a la pestaña. Desde la aplicación, una a la vez y no más de una cada pocos minutos. */
function siigoActualizar(libro) {
  return { siigo: actualizarCatalogo(libro, true) };
}

function celdaSiigo(tipo, valor, visto) {
  if (tipo === "texto") {
    return String(visto).trim();
  }
  if (tipo === "fecha") {
    return valor instanceof Date && !isNaN(valor.getTime()) ? valor.toISOString() : "";
  }
  return typeof valor === "number" && isFinite(valor) ? valor : null;
}

function leerUltimaSiigo(libro) {
  const texto = PropertiesService.getScriptProperties().getProperty("SIIGO_ULTIMA/" + libro.getId());
  return texto ? JSON.parse(texto) : null;
}

// --------------------------------------------------------------------- Descargar y escribir

/** Todo o nada: se descarga completo y solo entonces se escribe. Si algo falla, queda la copia anterior. */
function actualizarCatalogo(libro, desdeLaWeb) {
  const credenciales = credencialesSiigo();
  revisarPestanaSiigo(libro); // antes de gastar peticiones
  reservarDescarga(desdeLaWeb);
  let ok = false;
  try {
    const descarga = descargarSiigo(credenciales);
    const resumen = conCandado(function () { return escribirSiigo(libro, descarga); });
    ok = true;
    return resumen;
  } finally {
    liberarDescarga(ok);
  }
}

/** Una descarga a la vez: dos juntas pedirían el doble de rápido y Siigo las frenaría. */
function reservarDescarga(desdeLaWeb) {
  conCandado(function () {
    const propiedades = PropertiesService.getScriptProperties();
    const ahora = Date.now();
    const enCurso = Number(propiedades.getProperty("SIIGO_DESCARGANDO")) || 0;
    if (ahora - enCurso < SIIGO.minutosDescargando * 60000) {
      throw new Error("Ya se está descargando de Siigo. Espera un par de minutos.");
    }
    const anterior = JSON.parse(propiedades.getProperty("SIIGO_INTENTO") || "null");
    if (desdeLaWeb && anterior) {
      const desde = anterior.fin + (anterior.ok ? SIIGO.minutosTrasDescarga : SIIGO.minutosTrasFalla) * 60000;
      if (ahora < desde) {
        const minutos = Math.ceil((desde - ahora) / 60000);
        throw new Error((anterior.ok ? "Siigo se actualizó hace poco." : "La última actualización falló.") +
          " Puedes volver a intentarlo en " + minutos + (minutos === 1 ? " minuto." : " minutos."));
      }
    }
    propiedades.setProperty("SIIGO_DESCARGANDO", String(ahora));
  });
}

function liberarDescarga(ok) {
  const propiedades = PropertiesService.getScriptProperties();
  propiedades.setProperty("SIIGO_INTENTO", JSON.stringify({ fin: Date.now(), ok: ok }));
  propiedades.deleteProperty("SIIGO_DESCARGANDO");
}

/** Pide todas las páginas de productos, de a varias y con pausas. Devuelve los productos sin repetir. */
function descargarSiigo(credenciales) {
  const sesion = abrirSesionSiigo(credenciales);
  const bodegas = comoListaSiigo(consultarSiigo(sesion, [{ ruta: "/v1/warehouses" }])[0]);
  const primera = consultarSiigo(sesion, [paginaSiigo(1)])[0];
  const total = primera && primera.pagination ? Number(primera.pagination.total_results) : NaN;
  if (!(total >= 0)) {
    throw new Error("Siigo no dijo cuántos productos hay. No se cambió nada.");
  }
  const productos = new Map();
  const agregar = function (pagina) {
    comoListaSiigo(pagina).forEach(function (producto) {
      if (producto && (producto.id || producto.code)) {
        productos.set(producto.id || "codigo/" + producto.code, producto);
      }
    });
  };
  agregar(primera);
  const paginas = Math.ceil(total / SIIGO.porPagina);
  for (let desde = 2; desde <= paginas; desde += SIIGO.porLote) {
    const lote = [];
    for (let numero = desde; numero <= Math.min(paginas, desde + SIIGO.porLote - 1); numero++) {
      lote.push(paginaSiigo(numero));
    }
    consultarSiigo(sesion, lote).forEach(agregar);
  }
  // Si alguien crea o borra productos mientras tanto, las páginas se corren y alguno queda por fuera.
  if (productos.size < total) {
    throw new Error("Siigo cambió mientras se descargaba (llegaron " + productos.size + " de " + total + " productos). No se cambió nada: intenta de nuevo.");
  }
  return {
    productos: Array.from(productos.values()),
    bodegas: bodegas,
    peticiones: sesion.peticiones,
    segundos: Math.round((Date.now() - sesion.inicio) / 1000)
  };
}

function paginaSiigo(numero) {
  return { ruta: "/v1/products", parametros: { page: numero, page_size: SIIGO.porPagina } };
}

/** Siigo entrega algunas listas como arreglo y otras dentro de "results". */
function comoListaSiigo(datos) {
  if (Array.isArray(datos)) {
    return datos;
  }
  return datos && Array.isArray(datos.results) ? datos.results : [];
}

/** La pestaña se escribe encima, de una vez, y luego se limpia lo que sobra: nunca queda vacía a mitad. */
function escribirSiigo(libro, descarga) {
  const catalogo = armarCatalogoSiigo(descarga);
  const hoja = abrirPestanaSiigo(libro);
  const valores = [catalogo.columnas.map(function (columna) { return columna.titulo; })].concat(catalogo.filas);
  const alto = valores.length;
  const ancho = catalogo.columnas.length;
  const antes = { filas: hoja.getLastRow(), columnas: hoja.getLastColumn() };
  asegurarTamano(hoja, alto, ancho);
  try {
    // El formato va antes que el valor: así "0101544" se queda como texto, con su cero.
    hoja.getRange(1, 1, hoja.getMaxRows(), hoja.getMaxColumns()).clearFormat();
    catalogo.columnas.forEach(function (columna, j) {
      if (FORMATOS_SIIGO[columna.tipo]) {
        hoja.getRange(1, j + 1, alto, 1).setNumberFormat(FORMATOS_SIIGO[columna.tipo]);
      }
    });
  } catch (error) {
    console.warn("Formato no permitido: " + textoDeError(error));
  }
  hoja.getRange(1, 1, alto, ancho).setValues(valores);
  if (antes.filas > alto) {
    hoja.getRange(alto + 1, 1, antes.filas - alto, Math.max(antes.columnas, ancho)).clearContent();
  }
  if (antes.columnas > ancho) {
    hoja.getRange(1, ancho + 1, alto, antes.columnas - ancho).clearContent();
  }
  hoja.getRange(1, 1, 1, ancho).setFontWeight("bold").setBackground(COLOR_TITULO).setFontColor("#ffffff");
  hoja.getRange(1, 1).setNote("Copia de Siigo, solo para consultar. Se reemplaza completa cada vez que se actualiza: lo que escribas aquí se pierde.");
  hoja.setFrozenRows(1);
  catalogo.columnas.forEach(function (columna, j) {
    if (j >= antes.columnas) {
      hoja.setColumnWidth(j + 1, columna.ancho);
    }
  });
  const ultima = {
    fecha: new Date().toISOString(),
    productos: catalogo.filas.length,
    columnas: catalogo.columnas.map(function (columna) { return { clave: columna.clave, titulo: columna.titulo, tipo: columna.tipo, nombre: columna.nombre || "" }; }),
    segundos: descarga.segundos,
    peticiones: descarga.peticiones
  };
  PropertiesService.getScriptProperties().setProperty("SIIGO_ULTIMA/" + libro.getId(), JSON.stringify(ultima));
  return { fecha: ultima.fecha, productos: ultima.productos, segundos: ultima.segundos, peticiones: ultima.peticiones, enlace: enlaceDe(libro, hoja) };
}

/** La pestaña «Siigo» la crea este script. Si ya hay una con otros datos, no se toca. */
function abrirPestanaSiigo(libro) {
  revisarPestanaSiigo(libro);
  const hoja = libro.getSheetByName(SIIGO.pestana) || libro.insertSheet(SIIGO.pestana, libro.getNumSheets());
  PropertiesService.getScriptProperties().setProperty("SIIGO_HOJA/" + libro.getId(), String(hoja.getSheetId()));
  return hoja;
}

function revisarPestanaSiigo(libro) {
  const hoja = libro.getSheetByName(SIIGO.pestana);
  if (hoja && !pestanaSiigo(libro) && hoja.getLastRow() > 0) {
    throw new Error("Ya hay una pestaña «" + SIIGO.pestana + "» con otros datos. Cámbiale el nombre y se creará una nueva.");
  }
}

/** La pestaña «Siigo», solo si la escribió este script. */
function pestanaSiigo(libro) {
  const hoja = libro.getSheetByName(SIIGO.pestana);
  const nuestra = PropertiesService.getScriptProperties().getProperty("SIIGO_HOJA/" + libro.getId());
  return hoja && String(hoja.getSheetId()) === nuestra ? hoja : null;
}

/** Una columna por dato, para Power BI. Las de bodegas y listas de precio salen de lo que trae Siigo. */
function armarCatalogoSiigo(descarga) {
  const productos = descarga.productos.slice().sort(function (a, b) {
    const x = String(a.code || "");
    const y = String(b.code || "");
    return x < y ? -1 : x > y ? 1 : 0;
  });
  const columna = function (clave, titulo, tipo, ancho, leer, nombre) {
    return { clave: clave, titulo: titulo, tipo: tipo, ancho: ancho, leer: leer, nombre: nombre };
  };
  const extra = function (p) { return p.additional_fields || {}; };
  const columnas = [
    columna("codigo", "Código", "texto", 90, function (p) { return p.code; }),
    columna("nombre", "Producto", "texto", 320, function (p) { return p.name; }),
    columna("referencia", "Referencia", "texto", 120, function (p) { return p.reference; }),
    columna("barras", "Código de barras", "texto", 140, function (p) { return extra(p).barcode; }),
    columna("grupo", "Grupo", "texto", 200, function (p) { return p.account_group && p.account_group.name; }),
    columna("tipo", "Tipo", "texto", 100, function (p) { return TIPOS_SIIGO[p.type] || p.type; }),
    columna("unidad", "Unidad", "texto", 90, function (p) { return p.unit_label || (p.unit && p.unit.name); }),
    columna("activo", "Activo", "texto", 70, function (p) { return siNo(p.active); }),
    columna("controla", "Controla inventario", "texto", 140, function (p) { return siNo(p.stock_control); }),
    columna("disponible", "Disponible", "numero", 100, function (p) { return numeroSiigo(p.available_quantity); })
  ].concat(bodegasSiigo(descarga.bodegas, productos).map(function (bodega) {
    const titulo = /^bodega\b/i.test(bodega.nombre) ? bodega.nombre : "Bodega " + bodega.nombre;
    return columna("bodega:" + bodega.id, titulo, "numero", 110, function (p) { return cantidadEnBodega(p, bodega.id); }, bodega.nombre);
  })).concat(listasSiigo(productos).map(function (lista) {
    return columna("precio:" + lista.clave, lista.titulo, "numero", 130, function (p) { return precioDeLista(p, lista.clave); });
  })).concat([
    columna("conIva", "Precio incluye IVA", "texto", 130, function (p) { return siNo(p.tax_included); }),
    columna("impuestos", "Impuestos", "texto", 120, function (p) {
      return (p.taxes || []).map(function (impuesto) { return impuesto && impuesto.name; }).filter(Boolean).join(", ");
    }),
    columna("marca", "Marca", "texto", 120, function (p) { return extra(p).brand; }),
    columna("modelo", "Modelo", "texto", 120, function (p) { return extra(p).model; }),
    columna("creado", "Creado", "fecha", 150, function (p) { return fechaSiigo((p.metadata || {}).created); }),
    columna("modificado", "Última modificación", "fecha", 160, function (p) { return fechaSiigo((p.metadata || {}).last_updated); }),
    columna("id", "ID Siigo", "texto", 110, function (p) { return p.id; })
  ]);
  // Dos bodegas o listas con el mismo nombre no pueden quedar con el mismo título.
  const usados = {};
  columnas.forEach(function (c) {
    let titulo = c.titulo;
    for (let n = 2; usados[comparable(titulo)]; n++) {
      titulo = c.titulo + " (" + n + ")";
    }
    usados[comparable(titulo)] = true;
    c.titulo = titulo;
  });
  const filas = productos.map(function (p) {
    return columnas.map(function (c) {
      const valor = c.leer(p);
      if (c.tipo === "texto") {
        return sinFormula(valor === null || valor === undefined ? "" : String(valor).trim());
      }
      return valor === null || valor === undefined ? "" : valor;
    });
  });
  return { columnas: columnas, filas: filas };
}

/** Las bodegas activas en el orden de Siigo, y cualquier otra en la que algún producto tenga cantidad. */
function bodegasSiigo(lista, productos) {
  const bodegas = [];
  const vistas = {};
  const agregar = function (bodega, siempre) {
    const id = bodega && bodega.id !== undefined && bodega.id !== null ? String(bodega.id) : "";
    if (!id || vistas[id] || !(siempre || bodega.active !== false)) {
      return;
    }
    vistas[id] = true;
    bodegas.push({ id: id, nombre: String(bodega.name || id).trim() });
  };
  lista.forEach(function (bodega) { agregar(bodega, false); });
  productos.forEach(function (p) { (p.warehouses || []).forEach(function (bodega) { agregar(bodega, true); }); });
  return bodegas;
}

/** Las listas de precio que aparecen en algún producto: pesos primero, en su orden. */
function listasSiigo(productos) {
  const listas = {};
  productos.forEach(function (p) {
    (p.prices || []).forEach(function (moneda) {
      (moneda && moneda.price_list || []).forEach(function (lista) {
        const clave = (moneda.currency_code || "") + "|" + lista.position;
        if (!listas[clave]) {
          const nombre = String(lista.name || "Precio " + lista.position).trim();
          const otra = moneda.currency_code && moneda.currency_code !== "COP" ? " (" + moneda.currency_code + ")" : "";
          listas[clave] = { clave: clave, moneda: moneda.currency_code === "COP" ? "" : moneda.currency_code || "", posicion: Number(lista.position) || 0, titulo: nombre + otra };
        }
      });
    });
  });
  return Object.keys(listas).map(function (clave) { return listas[clave]; }).sort(function (a, b) {
    return a.moneda < b.moneda ? -1 : a.moneda > b.moneda ? 1 : a.posicion - b.posicion;
  });
}

function cantidadEnBodega(producto, id) {
  const bodega = (producto.warehouses || []).filter(function (b) { return b && String(b.id) === id; })[0];
  return bodega ? numeroSiigo(bodega.quantity) : "";
}

function precioDeLista(producto, clave) {
  let valor = "";
  (producto.prices || []).forEach(function (moneda) {
    (moneda && moneda.price_list || []).forEach(function (lista) {
      if ((moneda.currency_code || "") + "|" + lista.position === clave) {
        valor = numeroSiigo(lista.value);
      }
    });
  });
  return valor;
}

function numeroSiigo(valor) {
  const numero = typeof valor === "string" && valor.trim() !== "" ? Number(valor) : valor;
  return typeof numero === "number" && isFinite(numero) ? numero : "";
}

function fechaSiigo(texto) {
  const fecha = new Date(texto);
  return texto && !isNaN(fecha.getTime()) ? fecha : "";
}

function siNo(valor) {
  return valor === true ? "Sí" : valor === false ? "No" : "";
}

// --------------------------------------------------------------------- Conexión con Siigo

/** La llave se lee de las Propiedades del script y no sale de aquí: no se escribe, no se devuelve, no se muestra. */
function credencialesSiigo() {
  const propiedades = PropertiesService.getScriptProperties();
  const leer = function (nombre) { return String(propiedades.getProperty(nombre) || "").trim(); };
  const faltan = ["SIIGO_USUARIO", "SIIGO_ACCESS_KEY", "SIIGO_PARTNER_ID"].filter(function (nombre) { return !leer(nombre); });
  if (faltan.length) {
    throw new Error("Falta configurar Siigo: en Apps Script → Configuración del proyecto → Propiedades del script, agrega " + faltan.join(", ") + ".");
  }
  const credenciales = { usuario: leer("SIIGO_USUARIO"), llave: leer("SIIGO_ACCESS_KEY"), partner: leer("SIIGO_PARTNER_ID") };
  if (!/^[A-Za-z0-9]{3,100}$/.test(credenciales.partner)) {
    throw new Error("SIIGO_PARTNER_ID debe tener de 3 a 100 letras o números, sin espacios: el Partner-ID de tu aplicación en Siigo.");
  }
  return credenciales;
}

function abrirSesionSiigo(credenciales) {
  return { credenciales: credenciales, token: "", renovado: false, peticiones: 0, inicio: Date.now(), proximo: 0 };
}

/** El token dura 24 horas: se guarda hasta 6 horas (lo máximo de Google) para no pedirlo en cada descarga. */
function tokenSiigo(sesion, renovar) {
  const cache = CacheService.getScriptCache();
  const clave = "SIIGO_TOKEN_" + huellaSiigo(sesion.credenciales); // otra llave no reutiliza el token de la anterior
  const guardado = renovar ? null : cache.get(clave);
  if (guardado) {
    return guardado;
  }
  const respuesta = pedirConReintentos(sesion, [{
    url: SIIGO.url + "/auth",
    method: "post",
    contentType: "application/json",
    headers: { Accept: "application/json", "Partner-Id": sesion.credenciales.partner },
    payload: JSON.stringify({ username: sesion.credenciales.usuario, access_key: sesion.credenciales.llave }),
    muteHttpExceptions: true,
    followRedirects: false
  }])[0];
  let datos = null;
  try {
    datos = JSON.parse(respuesta.getContentText());
  } catch (error) {
    datos = null;
  }
  if (respuesta.getResponseCode() !== 200 || !datos || typeof datos.access_token !== "string" || !datos.access_token) {
    throw new Error(esPasajeroSiigo(respuesta.getResponseCode())
      ? "No se pudo pedir el token a Siigo: " + explicarSiigo(respuesta, sesion) + " Intenta más tarde."
      : "Siigo no aceptó las credenciales: " + explicarSiigo(respuesta, sesion) +
        " Revisa SIIGO_USUARIO, SIIGO_ACCESS_KEY y SIIGO_PARTNER_ID en las Propiedades del script. Si en Siigo restableciste las credenciales, pega la Access Key nueva.");
  }
  const segundos = Math.min(Number(datos.expires_in) || 0, 24 * 3600);
  const guardar = Math.min(segundos - 3600, 21600); // al usarlo le debe quedar al menos una hora
  if (guardar > 60) {
    cache.put(clave, datos.access_token, guardar);
  }
  return datos.access_token;
}

/** Identifica servidor, usuario y llave sin guardarlos. */
function huellaSiigo(credenciales) {
  const texto = [SIIGO.url, credenciales.usuario, credenciales.llave, credenciales.partner].join("\n");
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, texto, Utilities.Charset.UTF_8)
    .map(function (byte) { return ("0" + ((byte + 256) % 256).toString(16)).slice(-2); })
    .join("");
}

/** Consultas GET. Si el token venció, se pide otro una sola vez. Devuelve los datos de cada una, en orden. */
function consultarSiigo(sesion, consultas) {
  if (!sesion.token) {
    sesion.token = tokenSiigo(sesion, false);
  }
  const respuestas = pedirConReintentos(sesion, consultas.map(function (consulta) { return solicitudSiigo(sesion, consulta); }));
  const vencidas = [];
  respuestas.forEach(function (respuesta, i) {
    if (respuesta.getResponseCode() === 401) {
      vencidas.push(i);
    }
  });
  if (vencidas.length && !sesion.renovado) {
    sesion.renovado = true;
    sesion.token = tokenSiigo(sesion, true);
    const otraVez = pedirConReintentos(sesion, vencidas.map(function (i) { return solicitudSiigo(sesion, consultas[i]); }));
    vencidas.forEach(function (i, k) { respuestas[i] = otraVez[k]; });
  }
  return respuestas.map(function (respuesta, i) {
    if (respuesta.getResponseCode() !== 200) {
      throw new Error("Siigo no entregó " + consultas[i].ruta + ": " + explicarSiigo(respuesta, sesion) + " No se cambió nada.");
    }
    try {
      return JSON.parse(respuesta.getContentText());
    } catch (error) {
      throw new Error("Siigo respondió algo que no se entiende en " + consultas[i].ruta + ". No se cambió nada.");
    }
  });
}

function solicitudSiigo(sesion, consulta) {
  const parametros = consulta.parametros || {};
  const texto = Object.keys(parametros)
    .map(function (clave) { return encodeURIComponent(clave) + "=" + encodeURIComponent(parametros[clave]); })
    .join("&");
  return {
    url: SIIGO.url + consulta.ruta + (texto ? "?" + texto : ""),
    method: "get",
    contentType: "application/json",
    headers: { Authorization: "Bearer " + sesion.token, Accept: "application/json", "Partner-Id": sesion.credenciales.partner },
    muteHttpExceptions: true,
    followRedirects: false
  };
}

/** Reintenta solo lo pasajero: sin conexión, «vas muy rápido» (429) o Siigo caído un momento. */
function pedirConReintentos(sesion, solicitudes) {
  const respuestas = new Array(solicitudes.length);
  let pendientes = solicitudes.map(function (_, i) { return i; });
  for (let intento = 0; ; intento++) {
    const recibidas = enviarConEspera(sesion, pendientes.map(function (i) { return solicitudes[i]; }));
    const otraVez = [];
    recibidas.forEach(function (respuesta, k) {
      respuestas[pendientes[k]] = respuesta;
      if (esPasajeroSiigo(respuesta.getResponseCode())) {
        otraVez.push(pendientes[k]);
      }
    });
    if (!otraVez.length || intento >= SIIGO.esperas.length) {
      return respuestas;
    }
    dormirSiigo(sesion, SIIGO.esperas[intento] * 1000);
    pendientes = otraVez;
  }
}

/** Va despacio: cada tanda espera lo necesario para no pasar de SIIGO.porMinuto. */
function enviarConEspera(sesion, solicitudes) {
  const espera = sesion.proximo - Date.now();
  if (espera > 0) {
    dormirSiigo(sesion, espera);
  }
  revisarTiempoSiigo(sesion);
  sesion.proximo = Date.now() + solicitudes.length * 60000 / SIIGO.porMinuto;
  sesion.peticiones += solicitudes.length;
  return enviarASiigo(solicitudes);
}

/** Única salida hacia Siigo. Deja pasar el token y consultas GET a /v1/…: este script no puede cambiar nada en Siigo. */
function enviarASiigo(solicitudes) {
  solicitudes.forEach(function (solicitud) {
    const metodo = String(solicitud && solicitud.method || "").toLowerCase();
    const url = String(solicitud && solicitud.url || "");
    const ruta = url.indexOf(SIIGO.url + "/") === 0 ? url.slice(SIIGO.url.length).split("?")[0] : "";
    const esToken = metodo === "post" && url === SIIGO.url + "/auth";
    const esConsulta = metodo === "get" && RUTA_SIIGO.test(ruta) && solicitud.payload === undefined;
    if (!esToken && !esConsulta) {
      throw new Error("Bloqueado: este script solo lee de Siigo (" + metodo.toUpperCase() + " " + url.split("?")[0] + ").");
    }
  });
  try {
    return UrlFetchApp.fetchAll(solicitudes);
  } catch (error) {
    const texto = textoDeError(error);
    if (/script\.external_request|permission|permiso|autoriz/i.test(texto)) {
      throw new Error(FALTA_AUTORIZAR);
    }
    if (!/timeout|tiempo de espera|address unavailable|direcci[oó]n no disponible|dns|unexpected error|error inesperado/i.test(texto)) {
      throw error;
    }
    const falla = "No hubo conexión con Siigo (" + texto.slice(0, 120) + ").";
    return solicitudes.map(function () {
      return { getResponseCode: function () { return 0; }, getContentText: function () { return ""; }, falla: falla };
    });
  }
}

function esPasajeroSiigo(codigo) {
  return codigo === 0 || codigo === 408 || codigo === 429 || codigo >= 500;
}

function dormirSiigo(sesion, milisegundos) {
  if (Date.now() + milisegundos - sesion.inicio > SIIGO.limite * 1000) {
    throw new Error("Siigo está respondiendo muy lento. No se cambió nada: intenta de nuevo más tarde.");
  }
  Utilities.sleep(Math.ceil(milisegundos));
}

/** Google detiene el script a los 6 minutos: mejor parar antes y dejar la copia anterior entera. */
function revisarTiempoSiigo(sesion) {
  if (Date.now() - sesion.inicio > SIIGO.limite * 1000) {
    throw new Error("Siigo está respondiendo muy lento. No se cambió nada: intenta de nuevo más tarde.");
  }
}

/** Texto corto con el código HTTP y los errores que manda Siigo, sin la llave ni el token. */
function explicarSiigo(respuesta, sesion) {
  const codigo = respuesta.getResponseCode();
  let texto;
  if (!codigo) {
    texto = respuesta.falla || "No hubo conexión con Siigo.";
  } else {
    let detalle = "";
    try {
      const datos = JSON.parse(respuesta.getContentText());
      const errores = datos && (datos.Errors || datos.errors);
      if (Array.isArray(errores)) {
        detalle = errores
          .map(function (e) { return [e && (e.Code || e.code), e && (e.Message || e.message)].filter(Boolean).join(": "); })
          .filter(Boolean).join(" | ");
      }
    } catch (error) {
      detalle = ""; // no era JSON
    }
    texto = "HTTP " + codigo + (NOMBRES_HTTP[codigo] ? " (" + NOMBRES_HTTP[codigo] + ")" : "") + (detalle ? " · " + detalle.slice(0, 240) : "") + ".";
  }
  [sesion.credenciales.llave, sesion.token].forEach(function (secreto) {
    if (secreto && secreto.length >= 6) {
      texto = texto.split(secreto).join("•••");
    }
  });
  return texto;
}
