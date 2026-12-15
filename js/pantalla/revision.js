/*
 * «Revisar datos» en la vista de Siigo: lo que conviene arreglar en Siigo (repetidos, nombres, referencias…), con ejemplos
 * y la lista para descargar. Solo lee la copia del catálogo: no cambia nada en Siigo. «Corregir» lleva a corregirlo
 * (pantalla/correccion.js).
 */
(function (App) {
  "use strict";

  const { buscar, crear } = App.dom;
  const { mostrar } = App.numeros;
  const EJEMPLOS = 4;        // productos de ejemplo por punto
  const GRUPOS_EJEMPLO = 3;  // en los repetidos, grupos de ejemplo
  const POR_GRUPO = 4;       // y productos de cada grupo
  let ventana, resumen, puntos, boton;
  let ultimo = null;         // { copia, analisis }: lo que se ve

  function montar() {
    ventana = buscar("#dialogo-revision");
    resumen = buscar("#revision-resumen");
    puntos = buscar("#revision-puntos");
    boton = buscar("#siigo-revisar");
    boton.addEventListener("click", abrir);
    buscar("#revision-cerrar").addEventListener("click", () => ventana.close());
    buscar("#revision-todo").addEventListener("click", () => descargarTodo());
    buscar("#revision-corregir").addEventListener("click", () => {
      ventana.close();
      App.vistaCorreccion.abrir();
    });
    ventana.addEventListener("click", (evento) => { if (evento.target === ventana && App.dom.fuera(ventana, evento)) ventana.close(); });
    ventana.addEventListener("close", () => { // con «Corregir», ya hay otra ventana abierta: el cursor se queda en ella
      if (App.vistas.esSiigo() && !App.tactil.activo() && !document.querySelector("dialog[open]")) App.vistaSiigo.enfocar();
    });
  }

  function analisis() {
    const copia = App.frente.catalogo();
    if (!copia) return null;
    if (!ultimo || ultimo.copia !== copia) ultimo = { copia, analisis: App.revision.de(copia) }; // se revisa una vez por copia
    return ultimo.analisis;
  }

  function abrir() {
    const datos = analisis();
    if (!datos) {
      App.mensajes.nota("Aún no hay copia de Siigo en este equipo: pulsa «Actualizar desde Siigo»");
      return;
    }
    const conAlgo = datos.productos.length;
    resumen.textContent = conAlgo
      ? "De " + mostrar(datos.revisados) + " productos activos, " + mostrar(conAlgo) + " tienen algo por arreglar."
      : "Los " + mostrar(datos.revisados) + " productos activos tienen sus datos en orden.";
    puntos.replaceChildren(...datos.puntos.map(tarjeta));
    buscar("#revision-todo").hidden = !conAlgo;
    buscar("#revision-corregir").hidden = !conAlgo;
    ventana.showModal();
    buscar("#revision-titulo").focus();
    puntos.scrollTop = 0;
  }

  /** Un problema: cuántos, por qué importa, algunos ejemplos y su lista. */
  function tarjeta(punto) {
    const descargar = crear("button", { clase: "boton revision-bajar", type: "button" }, App.dom.icono("bajar"), crear("span", { texto: "Lista" }));
    descargar.addEventListener("click", () => descargarPunto(punto));
    return crear("section", { clase: "revision-punto", "data-clave": punto.clave },
      crear("header", {},
        crear("h3", {}, crear("span", { texto: punto.titulo }), crear("b", { texto: mostrar(cuantos(punto)) })),
        descargar),
      crear("p", { clase: "revision-porque", texto: punto.porque }),
      ejemplos(punto));
  }

  /** En los repetidos se cuentan los grupos; en lo demás, los productos. */
  function cuantos(punto) {
    return punto.clave === "repetidos" ? new Set(punto.casos.map((caso) => caso.grupo)).size : punto.casos.length;
  }

  function ejemplos(punto) {
    if (punto.clave === "repetidos") {
      const grupos = [];
      punto.casos.forEach((caso) => {
        if (grupos.length < GRUPOS_EJEMPLO || grupos[grupos.length - 1].numero === caso.grupo) {
          if (!grupos.length || grupos[grupos.length - 1].numero !== caso.grupo) grupos.push({ numero: caso.grupo, casos: [] });
          grupos[grupos.length - 1].casos.push(caso);
        }
      });
      return crear("div", { clase: "revision-grupos" }, ...grupos.map((grupo) => crear("ul", { clase: "revision-ejemplos" },
        ...grupo.casos.slice(0, POR_GRUPO).map((caso) => ejemplo(caso, false)),
        ...(grupo.casos.length > POR_GRUPO ? [crear("li", { clase: "revision-mas", texto: "y " + (grupo.casos.length - POR_GRUPO) + " más iguales" })] : []))),
        ...(cuantos(punto) > grupos.length ? [mas(cuantos(punto) - grupos.length, "grupos")] : []));
    }
    const vistos = punto.casos.slice(0, EJEMPLOS);
    return crear("div", {}, crear("ul", { clase: "revision-ejemplos" }, ...vistos.map((caso) => ejemplo(caso, true))),
      ...(punto.casos.length > vistos.length ? [mas(punto.casos.length - vistos.length, "productos")] : []));
  }

  /** Tocarlo cierra la ventana y lo muestra en la vista de Siigo. */
  function ejemplo(caso, conNota) {
    const { producto } = caso;
    const boton = crear("button", { type: "button", title: "Ver en Siigo" },
      crear("span", { clase: "revision-nombre", texto: producto.nombre || "(sin nombre)" }),
      crear("small", { texto: [producto.codigo, conNota ? caso.nota : producto.referencia].filter(Boolean).join(" · ") }));
    boton.addEventListener("click", () => {
      ventana.close();
      App.vistaSiigo.verLeido(producto, producto.codigo || producto.nombre);
    });
    return crear("li", {}, boton);
  }

  /** «y 1 producto más en la lista», «y 23 grupos más en la lista» */
  function mas(cuantos, que) {
    return crear("p", { clase: "revision-mas", texto: "y " + mostrar(cuantos) + " " + (cuantos === 1 ? que.slice(0, -1) : que) + " más en la lista" });
  }

  function descargarPunto(punto) {
    const fichas = new Map(ultimo.analisis.productos.map((ficha) => [ficha.producto, ficha]));
    const filas = punto.casos.map(({ producto, nota, grupo }) => {
      const ficha = fichas.get(producto) || {};
      return { producto, que: punto.titulo, nota, grupo,
        nombre: punto.clave === "nombres" ? ficha.nombre : "", marca: punto.clave === "marcaEnReferencia" ? ficha.marca : "" };
    });
    App.descarga.bajar(App.csv.revision(filas), "siigo-" + archivo(punto.clave));
    App.mensajes.bien(punto.titulo + ": lista descargada");
  }

  /** Un producto por fila, con todo lo que tiene por revisar. En Excel, ordenar por «Grupo de parecidos» junta los repetidos. */
  function descargarTodo() {
    const filas = ultimo.analisis.productos.map(({ producto, problemas, nombre, marca, grupo }) =>
      ({ producto, que: problemas.join(" · "), nota: "", nombre, marca, grupo }));
    App.descarga.bajar(App.csv.revision(filas), "siigo-por-revisar");
    App.mensajes.bien(mostrar(filas.length) + " productos en la lista");
  }

  function archivo(clave) {
    return { repetidos: "repetidos", barrasRepetidas: "barras-repetidas", referenciasRepetidas: "referencias-repetidas", marcaEnReferencia: "referencias", nombres: "nombres",
      negativos: "negativos", sinPrecio: "sin-precio", sinBarras: "sin-barras" }[clave] || clave;
  }

  App.vistaRevision = { montar };
})(globalThis.App = globalThis.App || {});
