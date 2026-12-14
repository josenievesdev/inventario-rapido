/* La fila nueva: aquí se escribe. Lo que esté a medias se conserva aunque se cierre la ventana. */
(function (App) {
  "use strict";

  const { buscar, crear } = App.dom;
  const emisor = App.crearEmisor(); // avisa cada vez que cambia lo escrito en la fila nueva
  let fila, codigo, celdas, frente;
  let repetido = null;      // producto que ya usa el SKU escrito
  let vaciarHasta = 0;      // plazo para el segundo Esc

  function montar() {
    fila = buscar("#captura");
    codigo = crear("span", { clase: "codigo" });
    const pistas = { nombre: "Escribe el nombre", siigo: "Opcional" };
    celdas = App.columnas.map((columna) => App.celdas.nueva(columna, columna.titulo + ", producto nuevo", {
      placeholder: pistas[columna.clave]
    }));
    celdas[celdas.length - 1].setAttribute("enterkeyhint", "done");
    const boton = crear("button", { clase: "boton principal", type: "button", tabindex: "-1", texto: "Guardar" });
    boton.addEventListener("click", guardar);
    const ultima = crear("td", { clase: "fijo guardar", colspan: "2" }, boton);
    frente = App.frente.nueva();
    fila.append(
      crear("td", { clase: "fijo" }, codigo),
      ...App.tabla.casillas(celdas, frente),
      ultima
    );
    fila.addEventListener("input", alEscribir);
    fila.addEventListener("paste", alPegar);
    recuperarBorrador();
    pintar();
    [App.copiaSiigo, App.sincronizador].forEach((fuente) => fuente.alCambiar(pintarFrente));
  }

  function pintar() {
    codigo.textContent = App.inventario.siguienteCodigo();
    pintarFrente();
  }

  /** Stock de Siigo y diferencia mientras se escribe lo contado. */
  function pintarFrente() {
    const texto = (clave) => App.celdas.enFila(fila, clave).value;
    const contado = App.numeros.leer(texto("stock"));
    App.frente.pintar(frente, texto("siigo").trim(), Number.isNaN(contado) ? null : contado);
    emisor.emitir();
  }

  /** Pone estos datos en la fila nueva (por ejemplo, de una sugerencia de Siigo) y, si se dice, lleva el cursor a otra casilla. */
  function llenar(datos, siguiente) {
    Object.entries(datos).forEach(([clave, valor]) => {
      const celda = App.celdas.enFila(fila, clave);
      celda.value = App.productos.mostrarCasilla(App.celdas.columnaDe(celda), valor);
      App.celdas.marcar(celda, "");
    });
    repetido = null;
    vaciarHasta = 0;
    guardarBorrador();
    pintarFrente();
    if (siguiente) App.celdas.enfocar(App.celdas.enFila(fila, siguiente));
  }

  /* ---------- Borrador ---------- */

  function textos() {
    return Object.fromEntries(celdas.map((celda) => [celda.dataset.clave, celda.value]));
  }

  function tieneAlgo() { return celdas.some((celda) => celda.value.trim() !== ""); }

  function guardarBorrador() {
    try {
      if (tieneAlgo()) App.almacen.escribir("borrador", textos(), { calma: true });
      else App.almacen.quitar("borrador");
    } catch (fallo) {
      console.error("No se pudo conservar la fila a medias", fallo);
    }
  }

  function recuperarBorrador() {
    const borrador = App.almacen.leer("borrador", {});
    celdas.forEach((celda) => { celda.value = borrador[celda.dataset.clave] || ""; });
  }

  function alEscribir(evento) {
    App.celdas.marcar(evento.target, "");
    App.mensajes.quitarError();
    vaciarHasta = 0;
    if (App.celdas.columnaDe(evento.target).unico) repetido = null;
    guardarBorrador();
    pintarFrente();
  }

  /** Una fila copiada de Excel o Sheets se reparte: cada dato en su casilla. */
  function alPegar(evento) {
    const texto = evento.clipboardData.getData("text/plain").replace(/[\r\n]+$/, "");
    const variasFilas = /[\r\n]/.test(texto);
    if (!variasFilas && !texto.includes("\t")) return; // un solo dato: se pega normal
    evento.preventDefault();
    if (variasFilas) {
      App.mensajes.error("Pega una sola fila", evento.target);
      return;
    }
    const desde = celdas.indexOf(evento.target);
    const datos = texto.split("\t").slice(0, celdas.length - desde);
    datos.forEach((dato, i) => {
      celdas[desde + i].value = App.textos.limpiar(dato);
      App.celdas.marcar(celdas[desde + i], "");
    });
    repetido = null;
    vaciarHasta = 0;
    guardarBorrador();
    pintarFrente();
    App.celdas.enfocar(celdas[desde + datos.length - 1]);
  }

  /* ---------- Revisar y guardar ---------- */

  function rechazar(celda, error, quien) {
    App.celdas.marcar(celda, error);
    repetido = quien || null;
    App.mensajes.error(quien ? error + "  (Ctrl+↓)" : error, celda);
  }

  /** Al pasar de casilla: revisa el formato y si está repetido. Las vacías se revisan al guardar. */
  function confirmar(celda) {
    const columna = App.celdas.columnaDe(celda);
    const revision = App.productos.revisarCasilla(columna, celda.value, { exigir: false, buscarRepetido: App.inventario.buscarRepetido });
    if (revision.error) {
      rechazar(celda, revision.error, revision.repetido);
      celda.select();
      return false;
    }
    celda.value = App.productos.mostrarCasilla(columna, revision.valor);
    App.celdas.marcar(celda, "");
    avisarNombreRepetido(columna, revision.valor);
    return true;
  }

  function avisarNombreRepetido(columna, valor) {
    if (columna.clave !== "nombre" || !valor) return;
    const otro = App.inventario.buscarRepetido(columna, valor);
    if (otro) App.mensajes.nota("Mismo nombre que " + otro.codigo);
  }

  function guardar() {
    const { valores, errores } = App.productos.revisarFila(textos(), App.inventario.buscarRepetido);
    celdas.forEach((celda) => App.celdas.marcar(celda, ""));
    if (errores.length) {
      errores.forEach(({ clave, error }) => App.celdas.marcar(App.celdas.enFila(fila, clave), error));
      const [primero] = errores;
      const celda = App.celdas.enFila(fila, primero.clave);
      rechazar(celda, primero.error, primero.repetido);
      App.celdas.enfocar(celda);
      return false;
    }
    let producto;
    try {
      producto = App.inventario.agregar(valores);
    } catch (fallo) {
      console.error(fallo);
      App.mensajes.error("Sin espacio en el navegador: no se guardó", celdas[celdas.length - 1]);
      return false;
    }
    vaciar();
    App.tabla.resaltar(producto.id);
    App.filtros.limpiar();
    App.tabla.pintar();
    App.mensajes.mudo("Guardado " + producto.codigo + " " + producto.nombre);
    enfocar();
    return true;
  }

  function vaciar() {
    celdas.forEach((celda) => {
      celda.value = "";
      App.celdas.marcar(celda, "");
    });
    repetido = null;
    vaciarHasta = 0;
    guardarBorrador();
    pintar();
  }

  /* ---------- Teclas propias de esta fila ---------- */

  /** Esc quita la búsqueda; si no hay, dos veces seguidas vacía la fila. */
  function escapar() {
    if (App.filtros.activo() || !tieneAlgo()) {
      App.filtros.limpiar();
      enfocar();
      return;
    }
    if (Date.now() > vaciarHasta) {
      vaciarHasta = Date.now() + 3000;
      App.mensajes.nota("Esc otra vez para vaciar la fila", 3000);
      return;
    }
    vaciar();
    App.mensajes.limpiar();
    enfocar();
  }

  /** Copia en la casilla lo del último producto guardado. */
  function repetirAnterior(celda) {
    const anterior = App.inventario.reciente();
    if (!anterior) return;
    const columna = App.celdas.columnaDe(celda);
    celda.value = App.productos.mostrarCasilla(columna, anterior[columna.clave]);
    celda.select();
    App.celdas.marcar(celda, "");
    guardarBorrador();
  }

  function irAlRepetido() { if (repetido) App.tabla.irA(repetido.id, "stock"); }
  function hayRepetido() { return Boolean(repetido); }

  /**
   * Sin borrador, busca el siguiente artículo. Con un producto, continúa su conteo.
   * Con el dedo no hace nada: el teclado del sistema solo sale si se toca una casilla.
   */
  function enfocar() {
    if (App.tactil.activo()) return;
    if (App.vistas.esSiigo()) { App.vistaSiigo.enfocar(); return; }
    if (!tieneAlgo()) { App.sugerencias.enfocar(); return; }
    const nombre = App.celdas.enFila(fila, "nombre");
    App.celdas.enfocar(nombre.value.trim() ? App.celdas.enFila(fila, "stock") : nombre);
  }

  function contiene(nodo) { return fila.contains(nodo); }

  App.captura = {
    montar, pintar, confirmar, guardar, escapar, repetirAnterior, irAlRepetido, hayRepetido, enfocar, contiene, llenar,
    fila: () => fila, alCambiar: emisor.escuchar
  };
})(globalThis.App = globalThis.App || {});
