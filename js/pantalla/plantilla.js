/*
 * «Pasar a Siigo»: la plantilla de Excel que la persona baja de Siigo, llena aquí con las correcciones guardadas en este equipo.
 * Siigo recibe hasta 500 productos por archivo. Desde aquí no se escribe en Siigo: el archivo lo sube la persona.
 */
(function (App) {
  "use strict";

  const { buscar, crear } = App.dom;
  const { mostrar } = App.numeros;
  const PRUEBA = 3; // productos del archivo de prueba
  const EXCEL = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  let ventana, archivo, resultado;
  let actual = null; // { libro, lectura, preparado, todos, prueba }: la plantilla elegida y lo que se armó con ella

  function montar() {
    ventana = buscar("#dialogo-plantilla");
    archivo = buscar("#plantilla-archivo");
    resultado = buscar("#plantilla-resultado");
    buscar("#plantilla-cerrar").addEventListener("click", () => ventana.close());
    ventana.addEventListener("click", (evento) => { if (evento.target === ventana && App.dom.fuera(ventana, evento)) ventana.close(); });
    buscar("#plantilla-elegir").addEventListener("click", () => archivo.click());
    archivo.addEventListener("change", () => {
      const elegido = archivo.files && archivo.files[0];
      archivo.value = ""; // la misma plantilla se puede volver a elegir
      if (elegido) leer(elegido);
    });
    resultado.addEventListener("click", (evento) => {
      const elegido = evento.target.closest("button[data-archivo]");
      if (elegido) bajar(elegido);
    });
  }

  function abrir() {
    actual = null;
    resultado.replaceChildren();
    if (!App.zip.disponible()) {
      resultado.append(aviso("mal", "Este navegador no sabe armar archivos de Excel: usa Chrome o Edge actualizados, o la app del computador."));
    }
    ventana.showModal();
    buscar("#plantilla-titulo").focus();
  }

  function aviso(tipo, texto) {
    return crear("p", { clase: "plantilla-aviso", "data-tipo": tipo }, App.dom.icono(tipo === "bien" ? "listo" : "alerta"), crear("span", { texto }));
  }

  /* ---------- Leer la plantilla elegida ---------- */

  async function leer(elegido) {
    actual = null;
    resultado.replaceChildren(crear("p", { clase: "plantilla-leyendo", texto: "Leyendo «" + elegido.name + "»…" }));
    try {
      if (!App.zip.disponible()) throw new Error("este navegador no sabe abrir archivos de Excel");
      const libro = await App.xlsx.abrir(new Uint8Array(await elegido.arrayBuffer()));
      const lectura = App.plantilla.leer(libro);
      const guardadas = App.cambiosSiigo.todas().filter(App.correcciones.tieneCambios);
      const preparado = App.plantilla.preparar(lectura, guardadas, App.frente.catalogo());
      actual = { libro, lectura, preparado, todos: null, prueba: null, nombre: elegido.name };
      pintar(guardadas.length);
    } catch (error) {
      console.error("Plantilla:", error);
      resultado.replaceChildren(aviso("mal", "No se pudo usar «" + elegido.name + "»: " + error.message + "."));
    }
  }

  function pintar(guardadas) {
    const { lectura, preparado } = actual;
    const nodos = [];
    const columnas = Object.entries(lectura.columnas).map(([dato, { columna }]) =>
      (dato === "codigo" ? "Código" : App.correcciones.campo(dato).titulo) + " (" + App.xlsx.letrasDeColumna(columna) + ")");
    nodos.push(crear("p", { clase: "plantilla-columnas" }, crear("b", { texto: "Columnas que se llenan: " }), columnas.join(" · ")));
    if (preparado.vacia) {
      const otras = lectura.otras.length ? " Estas columnas quedan vacías, revísalas antes de subirla: " + lectura.otras.join(", ") + "." : "";
      nodos.push(aviso("ojo", "La plantilla vino sin productos: cada fila se llena con lo que dice la copia de Siigo y lo corregido." + otras));
    } else {
      const van = preparado.filas.length;
      nodos.push(crear("p", { texto: "La plantilla trae " + cuantos(lectura.productos.size) + ". Tienes " + cuantos(guardadas, "producto corregido", "productos corregidos") +
        ": " + (van === 1 ? "1 va" : mostrar(van) + " van") + " en ella." }));
      if (preparado.faltan.length) {
        nodos.push(aviso("ojo", cuantos(preparado.faltan.length, "corregido no viene", "corregidos no vienen") +
          " en esta plantilla: son de otro grupo de inventario. Baja la plantilla de ese grupo y elígela aquí."));
      }
    }
    Object.entries(preparado.sinColumna).forEach(([dato, n]) => {
      const titulo = App.correcciones.campo(dato).titulo;
      nodos.push(aviso("ojo", "La plantilla no trae la columna «" + titulo + "»: " + (n === 1 ? "1 corrección" : mostrar(n) + " correcciones") +
        " de " + titulo.toLowerCase() + " no van. Al bajarla en Siigo, marca ese campo."));
    });
    if (preparado.distintos.length) {
      nodos.push(aviso("mal", (preparado.distintos.length === 1 ? "1 dato cambió" : mostrar(preparado.distintos.length) + " datos cambiaron") +
        " en Siigo después de tu corrección: no van, para no pisar lo de Siigo. Revísalos en «Guardados»."));
    }
    if (preparado.yaEstaban) {
      nodos.push(aviso("bien", (preparado.yaEstaban === 1 ? "1 dato ya estaba" : mostrar(preparado.yaEstaban) + " datos ya estaban") + " así en Siigo."));
    }
    if (!preparado.filas.length) {
      nodos.push(aviso("ojo", "Con esta plantilla no hay nada que pasar a Siigo."));
      resultado.replaceChildren(...nodos);
      return;
    }
    const total = preparado.filas.length;
    const partes = Math.ceil(total / App.plantilla.MAXIMO);
    const botones = [];
    if (total > PRUEBA) botones.push(botonArchivo("prueba", "Prueba con " + PRUEBA + " productos", "Súbela primero"));
    for (let k = 0; k < partes; k++) {
      const desde = k * App.plantilla.MAXIMO + 1;
      const hasta = Math.min(total, desde + App.plantilla.MAXIMO - 1);
      botones.push(botonArchivo(String(k), partes === 1 ? "Archivo con " + cuantos(total) : "Archivo " + (k + 1) + " de " + partes,
        partes === 1 ? "Siigo recibe hasta 500 de una vez" : "Productos " + mostrar(desde) + " a " + mostrar(hasta)));
    }
    nodos.push(crear("div", { clase: "plantilla-archivos" }, ...botones));
    const revisar = "mira en Siigo que esos productos quedaron bien: con su mismo código y sin repetirse.";
    nodos.push(crear("p", { clase: "plantilla-nota", texto: (total > PRUEBA ? "La primera vez sube la prueba y " + revisar + " Si algo sale mal, no subas los demás. "
      : "Súbelo y " + revisar + " ") + "Después, «Actualizar desde Siigo»: lo que ya quedó sale de «Guardados»." }));
    resultado.replaceChildren(...nodos);
  }

  function cuantos(n, uno = "producto", varios = "productos") { return (n === 1 ? "1 " + uno : mostrar(n) + " " + varios); }

  function botonArchivo(cual, titulo, detalle) {
    return crear("button", { clase: "boton plantilla-archivo", type: "button", "data-archivo": cual },
      App.dom.icono("bajar"), crear("span", {}, crear("b", { texto: titulo }), crear("small", { texto: detalle })));
  }

  /* ---------- Bajar los archivos ---------- */

  async function bajar(elegido) {
    if (!actual || elegido.getAttribute("aria-busy") === "true") return;
    elegido.setAttribute("aria-busy", "true");
    try {
      const { libro, lectura, preparado } = actual;
      let bytes;
      let nombre;
      if (elegido.dataset.archivo === "prueba") {
        if (!actual.prueba) actual.prueba = (await App.plantilla.llenar(libro, lectura, preparado.filas, { solo: PRUEBA }))[0];
        bytes = actual.prueba.bytes;
        nombre = "siigo-prueba-" + PRUEBA + "-productos";
      } else {
        if (!actual.todos) actual.todos = await App.plantilla.llenar(libro, lectura, preparado.filas);
        const k = Number(elegido.dataset.archivo);
        bytes = actual.todos[k].bytes;
        nombre = "siigo-correcciones" + (actual.todos.length > 1 ? "-" + (k + 1) + "-de-" + actual.todos.length : "");
      }
      App.descarga.bajar(bytes, nombre, { tipo: EXCEL, extension: "xlsx" });
      elegido.setAttribute("data-bajado", "");
      App.mensajes.bien("Listo. Súbelo en Siigo: Importación › Selecciona un archivo › Importar", 6000);
    } catch (error) {
      console.error("Plantilla:", error);
      App.mensajes.nota("No se pudo armar el archivo: " + error.message, 8000);
    } finally {
      elegido.removeAttribute("aria-busy");
    }
  }

  App.vistaPlantilla = { montar, abrir };
})(globalThis.App = globalThis.App || {});
