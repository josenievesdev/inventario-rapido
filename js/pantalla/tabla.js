/* Las filas guardadas: se dibujan, se corrigen y muestran si ya están en Google Sheets. */
(function (App) {
  "use strict";

  const { buscar, crear, icono } = App.dom;
  // Después de «Contado», las dos columnas que solo se muestran: se leen como la resta Contado − En Siigo = Diferencia.
  const comparacion = [
    { clave: "en-siigo", titulo: "En Siigo", tipo: "decimal", parte: "siigo", ayuda: "Lo que dice Siigo: la suma de las bodegas CR 9 y CR 11" },
    { clave: "diferencia", titulo: "Diferencia", parte: "diferencia", ayuda: "Contado menos En Siigo. «Sobran»: contaste más que Siigo. «Faltan»: contaste menos." }
  ];
  const columnasVisibles = [...App.columnas, ...comparacion];
  const filas = new Map(); // id → { tr, codigo, estado, celdas, producto, firma }
  let cuerpo, vacio, mas, conteo;
  let limite = 0;
  let porResaltar = null;

  /* ---------- Montaje ---------- */

  function montar() {
    cuerpo = buscar("#filas");
    vacio = buscar("#vacio");
    mas = buscar("#mas");
    conteo = buscar("#conteo");
    limite = App.ajustes.filasPorPagina;
    montarTitulos();
    App.celdas.vigilarNumeros(buscar("#tabla"));
    cuerpo.addEventListener("focusin", alEntrar);
    cuerpo.addEventListener("focusout", alSalir);
    cuerpo.addEventListener("input", alEscribir);
    cuerpo.addEventListener("click", alPulsar);
    buscar("button", mas).addEventListener("click", mostrarMas);
    new IntersectionObserver((entradas) => { if (entradas[0].isIntersecting) mostrarMas(); }).observe(mas);
    const lienzo = buscar("#lienzo");
    App.filtros.alCambiar(() => { lienzo.scrollTop = cuerpo.scrollTop = 0; });
    App.copiaSiigo.alCambiar(pintarEstados); // llegó otra copia de Siigo: cambian las comparaciones
  }

  function montarTitulos() {
    const columnas = [
      { clave: "codigo", titulo: "Código", ayuda: "Código de esta aplicación" }, ...columnasVisibles,
      { clave: "estado", titulo: "" }, { clave: "acciones", titulo: "" }
    ];
    buscar("#anchos").append(...columnas.map(({ clave }) => crear("col", { clase: "col-" + clave })));
    buscar("#titulos").append(...columnas.map(({ clave, titulo, tipo, ayuda }) => crear(titulo ? "th" : "td", {
      scope: titulo ? "col" : null, "data-columna": clave, clase: tipo && tipo !== "texto" ? "numero" : null, title: ayuda || null, texto: titulo
    })));
  }

  function casillas(celdas, frente) {
    const entradas = Object.fromEntries(celdas.map((celda) => [celda.dataset.clave, celda]));
    return columnasVisibles.map(({ clave, titulo, parte }) => crear("td", {
      clase: (parte ? "calculada " : "casilla casilla-") + clave, "data-titulo": titulo
    }, parte ? frente[parte] : entradas[clave]));
  }

  /* ---------- Dibujo ---------- */

  /** Reutiliza las filas que ya existen para no perder el cursor ni lo que se está escribiendo. */
  function pintar() {
    const todos = App.inventario.todos();
    const lista = App.consultas.ordenar(App.filtros.aplicar(todos));
    const visibles = lista.slice(0, limite);
    const deseados = new Set(visibles.map((producto) => producto.id));
    const google = App.sincronizador.estado();

    let cursor = cuerpo.firstElementChild;
    visibles.forEach((producto) => {
      while (cursor && !deseados.has(cursor.dataset.id)) cursor = quitarFila(cursor);
      const fila = filas.get(producto.id) || crearFila(producto);
      pintarFila(fila, producto);
      pintarFrente(fila);
      pintarEstado(fila, google);
      if (fila.tr === cursor) cursor = cursor.nextElementSibling;
      else cuerpo.insertBefore(fila.tr, cursor);
    });
    while (cursor) cursor = quitarFila(cursor);

    mas.hidden = lista.length <= limite;
    conteo.textContent = App.filtros.activo() ? App.numeros.mostrar(lista.length) + " de " + App.numeros.mostrar(todos.length) : "";
    vacio.hidden = lista.length > 0;
    buscar("span", vacio).textContent = todos.length ? "Sin conteos con este filtro" : "Aún no hay productos contados";
    resaltarPendiente();
  }

  function pintarEstados() {
    const google = App.sincronizador.estado();
    filas.forEach((fila) => {
      pintarEstado(fila, google);
      pintarFrente(fila); // la copia de Siigo es la de la hoja conectada
    });
  }

  function pintarFrente(fila) {
    App.frente.pintar(fila.frente, fila.producto.siigo, fila.producto.stock);
  }

  function crearFila(producto) {
    const tr = crear("tr", { "data-id": producto.id });
    const codigo = crear("span", { clase: "codigo" });
    const claves = crear("span", { clase: "claves-fila", "aria-hidden": "true" }); // en la tarjeta del celular: Siigo y SKU junto al código
    const estado = crear("span", { clase: "marca-estado", role: "img" });
    const borrar = crear("button", { clase: "borrar", type: "button", tabindex: "-1", title: "Borrar" }, icono("borrar"));
    const celdas = App.columnas.map((columna) => App.celdas.nueva(columna, "", { tabindex: "-1" }));
    const frente = App.frente.nueva();
    const tds = casillas(celdas, frente);
    // El nombre completo, en varias líneas; la casilla queda encima y se ve al entrar a escribir.
    const nombre = crear("span", { clase: "nombre-completo", "aria-hidden": "true" });
    tds[App.columnas.findIndex((columna) => columna.clave === "nombre")].append(nombre);
    tr.append(
      crear("td", { clase: "fijo identidad" }, codigo, claves),
      ...tds,
      crear("td", { clase: "fijo situacion" }, estado),
      crear("td", { clase: "fijo accion" }, borrar)
    );
    const fila = { tr, codigo, claves, estado, celdas, frente, borrar, nombre, producto: null, firma: "" };
    filas.set(producto.id, fila);
    return fila;
  }

  function pintarFila(fila, producto) {
    if (fila.producto === producto) return;
    fila.producto = producto;
    fila.codigo.textContent = producto.codigo;
    fila.nombre.textContent = producto.nombre;
    fila.claves.textContent = [["Siigo", producto.siigo], ["SKU", producto.sku]].filter(([, valor]) => valor).map((par) => " · " + par.join(" ")).join("");
    fila.borrar.setAttribute("aria-label", "Borrar " + producto.codigo + " " + producto.nombre);
    fila.tr.classList.toggle("sin-stock", producto.stock === 0);
    fila.celdas.forEach((celda, i) => {
      const columna = App.columnas[i];
      celda.setAttribute("aria-label", columna.titulo + " de " + producto.codigo);
      if (celda === document.activeElement) return; // no se toca lo que se está escribiendo
      celda.value = App.productos.mostrarCasilla(columna, producto[columna.clave]);
      App.celdas.marcar(celda, "");
    });
  }

  function pintarEstado(fila, google) {
    const [texto, tipo, dibujo] = describirEstado(fila.producto, google);
    const firma = texto + tipo;
    if (fila.firma === firma) return;
    fila.firma = firma;
    fila.estado.replaceChildren(icono(dibujo));
    fila.estado.dataset.tipo = tipo;
    fila.estado.dataset.icono = dibujo;
    fila.estado.title = texto;
    fila.estado.setAttribute("aria-label", texto);
  }

  function describirEstado(producto, google) {
    if (producto.estado === "error") return ["No se subió: " + producto.motivo, "mal", "alerta"];
    if (producto.estado === "ausente") return ["No está en la hoja", "ojo", "fuera"];
    if (!google.conectado) return ["Guardado en este equipo", "neutro", "local"];
    if (google.enviando.has(producto.id)) return ["Subiendo", "activo", "subir"];
    if (producto.estado === "pendiente") return ["Por subir", "ojo", "subir"];
    return ["En Google Sheets, pestaña Inventario", "bien", "listo"];
  }

  function quitarFila(tr) {
    const siguiente = tr.nextElementSibling;
    filas.delete(tr.dataset.id); // antes de sacarla: así perder el cursor no intenta guardar
    tr.remove();
    return siguiente;
  }

  function mostrarMas() {
    if (mas.hidden) return false;
    limite += App.ajustes.filasPorPagina;
    pintar();
    return true;
  }

  function resaltar(id) { porResaltar = id; }

  function resaltarPendiente() {
    const fila = porResaltar && filas.get(porResaltar);
    if (!fila) return;
    porResaltar = null;
    fila.tr.classList.add("recien");
    fila.tr.addEventListener("animationend", () => fila.tr.classList.remove("recien"), { once: true });
  }

  /* ---------- Correcciones ---------- */

  function alEntrar(evento) {
    const celda = evento.target;
    if (celda.classList.contains("celda")) celda.valorInicial = celda.value;
  }

  function alEscribir(evento) {
    App.celdas.marcar(evento.target, "");
    App.mensajes.quitarError();
  }

  /** Si se sale con el mouse dejando algo mal escrito, vuelve lo que había. */
  function alSalir(evento) {
    const celda = evento.target;
    if (!celda.classList.contains("celda") || !filas.has(celda.closest("tr").dataset.id)) return;
    const cambioDeVentana = celda === document.activeElement;
    if (cambioDeVentana && revisar(celda).error) return; // al volver se puede corregir
    if (confirmar(celda)) return;
    deshacer(celda);
    App.mensajes.nota("No se guardó el cambio");
  }

  function revisar(celda) {
    return App.productos.revisarCasilla(App.celdas.columnaDe(celda), celda.value, {
      exigir: true,
      buscarRepetido: (columna, valor) => App.inventario.buscarRepetido(columna, valor, celda.closest("tr").dataset.id)
    });
  }

  /** Guarda la casilla. Devuelve false si lo escrito no sirve. */
  function confirmar(celda) {
    const id = celda.closest("tr").dataset.id;
    const producto = App.inventario.obtener(id);
    if (!producto) return true;
    const columna = App.celdas.columnaDe(celda);
    if (celda.value === celda.valorInicial) {
      deshacer(celda);
      return true;
    }
    const { valor, error } = revisar(celda);
    if (error) {
      App.celdas.marcar(celda, error);
      App.mensajes.error(error, celda);
      return false;
    }
    if (valor !== producto[columna.clave]) {
      try {
        App.inventario.cambiar(id, columna.clave, valor);
      } catch (fallo) {
        console.error(fallo);
        App.mensajes.error("Sin espacio en el navegador", celda);
        return false;
      }
      App.mensajes.mudo(columna.titulo + " de " + producto.codigo + " guardado");
    }
    celda.value = celda.valorInicial = App.productos.mostrarCasilla(columna, valor);
    App.celdas.marcar(celda, "");
    return true;
  }

  /** Devuelve a la casilla lo que está guardado. */
  function deshacer(celda) {
    const producto = App.inventario.obtener(celda.closest("tr").dataset.id);
    if (!producto) return;
    const columna = App.celdas.columnaDe(celda);
    celda.value = celda.valorInicial = App.productos.mostrarCasilla(columna, producto[columna.clave]);
    App.celdas.marcar(celda, "");
  }

  function estaEditada(celda) { return celda.value !== celda.valorInicial; }

  function alPulsar(evento) {
    const boton = evento.target.closest(".borrar");
    if (boton) { borrar(boton.closest("tr").dataset.id); return; }
    // Clic en cualquier parte de la fila (código, En Siigo, Diferencia…): se elige esa fila y la ficha la muestra.
    const tr = evento.target.closest("tr[data-id]");
    if (!tr) return;
    if (App.tactil.activo()) { App.hojaConteo.abrirProducto(tr.dataset.id); return; } // con el dedo: la hoja de conteo
    if (!evento.target.closest("input, button") && !getSelection().toString()) App.celdas.enfocar(App.celdas.enFila(tr, "stock"));
  }

  /** Pide confirmar. La fila puede no estar dibujada (desde la hoja de conteo, con otro filtro). */
  async function borrar(id) {
    const producto = App.inventario.obtener(id);
    if (!producto) return;
    const fila = filas.get(id);
    const activa = fila && fila.tr.contains(document.activeElement) ? document.activeElement : null;
    const clave = activa && activa.dataset.clave;
    const acepta = await App.dialogos.confirmarBorrado(producto);
    const vecina = fila && (fila.tr.nextElementSibling || fila.tr.previousElementSibling);
    if (acepta && App.inventario.obtener(id)) {
      try {
        App.inventario.borrar(id);
        App.mensajes.bien("Producto borrado");
      } catch (fallo) {
        console.error(fallo);
        App.mensajes.error("Sin espacio en el navegador");
      }
    }
    const destino = fila && fila.tr.isConnected ? fila.tr : vecina;
    const celda = clave && destino && destino.isConnected ? App.celdas.enFila(destino, clave) : null;
    if (celda) App.celdas.enfocar(celda);
    else App.captura.enfocar();
  }

  /* ---------- Para moverse ---------- */

  function primera() { return cuerpo.firstElementChild; }

  function siguiente(tr) {
    if (!tr.nextElementSibling) mostrarMas();
    return tr.nextElementSibling;
  }

  /** Deja a la vista un conteo aunque esté fuera del filtro o de la página visible. Devuelve su fila, o null. */
  function revelar(id) {
    if (!App.inventario.obtener(id)) return null;
    if (!filas.has(id)) App.filtros.limpiar();
    if (!filas.has(id)) {
      const indice = App.consultas.ordenar(App.inventario.todos()).findIndex((producto) => producto.id === id);
      limite = Math.max(limite, indice + 1);
      pintar();
    }
    const fila = filas.get(id);
    if (!fila) return null;
    fila.tr.scrollIntoView({ block: "nearest" });
    return fila.tr;
  }

  /** Revela el conteo y pone el cursor en esa casilla. */
  function irA(id, clave) {
    const tr = revelar(id);
    if (tr) App.celdas.enfocar(App.celdas.enFila(tr, clave));
  }

  App.tabla = { montar, casillas, pintar, pintarEstados, resaltar, confirmar, deshacer, estaEditada, borrar, primera, siguiente, irA, revelar };
})(globalThis.App = globalThis.App || {});
