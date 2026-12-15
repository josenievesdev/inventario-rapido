/* Copia de respaldo en CSV: una columna por dato, sin adornos. */
(function (App) {
  "use strict";

  function celda(valor) {
    return '"' + String(valor).replace(/"/g, '""') + '"';
  }

  function numero(valor) {
    return valor === null ? "" : String(valor).replace(".", ",");
  }

  /** 2026-11-30 14:05:09, en la hora de este equipo. */
  function fecha(iso) {
    const f = new Date(iso);
    if (!iso || Number.isNaN(f.getTime())) return "";
    const dos = (n) => String(n).padStart(2, "0");
    return f.getFullYear() + "-" + dos(f.getMonth() + 1) + "-" + dos(f.getDate()) + " " +
      dos(f.getHours()) + ":" + dos(f.getMinutes()) + ":" + dos(f.getSeconds());
  }

  function crear(productos) {
    const titulos = ["Código", ...App.columnas.map(({ titulo, enHoja }) => enHoja || titulo), "Fecha registro", "Última actualización"];
    const lineas = productos.map((producto) => [
      celda(producto.codigo),
      ...App.columnas.map(({ clave, tipo }) => (tipo === "texto" ? celda(producto[clave]) : numero(producto[clave]))),
      celda(fecha(producto.registrado)), celda(fecha(producto.actualizado))
    ]);
    // El primer carácter invisible hace que Excel reconozca las tildes.
    return "﻿" + [titulos.map(celda), ...lineas].map((linea) => linea.join(";")).join("\r\n");
  }

  /** Las diferencias con Siigo (ver App.catalogo.diferencias), para el contador. bodegas: las del catálogo, en su orden. */
  function diferencias(filas, bodegas) {
    const titulos = ["Código Siigo", "Producto", "Referencia", ...bodegas.map((bodega) => bodega.nombre), "En Siigo", "Contado",
      "Diferencia (contado − Siigo)", "Qué pasa", "Compra", "Valor de la diferencia (a la compra)", "Filas del conteo"];
    const dato = (valor) => (typeof valor === "number" ? numero(valor) : valor === null || valor === undefined ? "" : celda(valor));
    const lineas = filas.map((f) => [f.codigo, f.nombre, f.referencia, ...bodegas.map((_, k) => f.bodegas[k]), f.siigo, f.contado,
      f.diferencia, f.que, f.compra, f.valor, f.filas].map(dato));
    return "﻿" + [titulos.map(celda), ...lineas].map((linea) => linea.join(";")).join("\r\n");
  }

  /**
   * Lo que conviene arreglar en Siigo (ver App.revision), para corregirlo a mano o con la plantilla de Excel de Siigo.
   * filas: [{ producto, que, nota, nombre, marca, grupo }]; nombre y marca son lo propuesto ("" si nada).
   */
  function revision(filas) {
    const titulos = ["Código Siigo", "Producto", "Referencia", "Marca", "Código de barras", "Grupo de inventario", "Disponible",
      "Qué revisar", "Detalle", "Nombre propuesto", "Marca propuesta", "Grupo de parecidos"];
    const dato = (valor) => (typeof valor === "number" ? numero(valor) : valor === null || valor === undefined ? "" : celda(valor));
    const lineas = filas.map(({ producto: p, que, nota, nombre, marca, grupo }) => [p.codigo, p.nombre, p.referencia, p.marca, p.barras, p.grupo,
      p.disponible, que, nota, nombre, marca, grupo].map(dato));
    return "﻿" + [titulos.map(celda), ...lineas].map((linea) => linea.join(";")).join("\r\n");
  }

  /**
   * Las correcciones guardadas, un dato por fila, para revisarlas con calma o mostrárselas a alguien.
   * filas: [{ codigo, producto (el nombre en Siigo), dato, antes, despues, como }]
   */
  function cambios(filas) {
    const titulos = ["Código Siigo", "Producto en Siigo", "Qué cambia", "En Siigo", "Corregido", "Cómo va", "Guardado"];
    const lineas = filas.map((f) => [f.codigo, f.producto, f.dato, f.antes, f.despues, f.como, fecha(f.cuando)].map((valor) => celda(valor ?? "")));
    return "﻿" + [titulos.map(celda), ...lineas].map((linea) => linea.join(";")).join("\r\n");
  }

  App.csv = { crear, fecha, diferencias, revision, cambios };
})(globalThis.App = globalThis.App || {});
