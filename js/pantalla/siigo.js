/*
 * Vista de Siigo en la zona principal (F2 o «Siigo» en el panel): todo el catálogo, buscar en él y ver un producto
 * con su precio en grande, como en la caja del supermercado. Desde el producto se pasa a contarlo o a escanear otro.
 * Solo consulta: no cambia nada en Siigo. «Corregir datos» guarda las correcciones en este equipo (pantalla/correccion.js).
 */
(function (App) {
  "use strict";

  const { buscar, crear } = App.dom;
  const { mostrar } = App.numeros;
  const fechas = new Intl.DateTimeFormat("es-CO", { dateStyle: "medium", timeStyle: "short" });
  const PASOS = { ArrowDown: 1, ArrowUp: -1, PageDown: 10, PageUp: -10 };
  const BODEGAS_EN_LISTA = 3; // las demás se ven en el detalle
  // La lista a todo el ancho (celular y tablet parada); acostado, el detalle va al lado. Igual que en siigo.css.
  const apilado = globalThis.matchMedia ? matchMedia("(max-width: 940px)") : null;
  const acostado = globalThis.matchMedia ? matchMedia("(max-width: 940px) and (max-height: 520px) and (orientation: landscape)") : null;
  let campo, titulos, lista, cajaLista, cuenta, detalle, estadoTexto, boton, enlace, entrada, cifra;
  let hoja, hojaCuerpo, hojaTitulo, hojaPie; // con el dedo y la lista a todo el ancho, el producto sube en una hoja sobre la lista
  let encontrados = [];  // todos los que coinciden, en orden
  let dibujados = 0;     // cuántos de ellos ya están en la lista: 7.000 filas de una vez trabarían la pantalla
  let columnas = [];     // las de la lista actual
  let elegido = -1;
  let reloj = 0;
  let pendiente = false; // se escribió y aún no se buscó
  let buscadoEn;         // catálogo con el que se buscó la última vez

  function montar() {
    campo = buscar("#siigo-buscar");
    titulos = buscar("#siigo-titulos");
    lista = buscar("#siigo-resultados");
    cajaLista = buscar(".siigo-lista");
    cuenta = buscar("#siigo-cuenta");
    detalle = buscar("#siigo-detalle");
    estadoTexto = buscar("#siigo-estado");
    boton = buscar("#siigo-actualizar");
    enlace = buscar("#siigo-hoja");
    entrada = buscar("#ver-siigo");
    cifra = buscar("#res-siigo");
    hoja = buscar("#hoja-siigo");
    hojaCuerpo = buscar("#hs-cuerpo");
    hojaTitulo = buscar("#hs-titulo");
    hojaPie = buscar("#hs-pie");
    entrada.addEventListener("click", () => App.vistas.ir("siigo"));
    campo.addEventListener("input", () => {
      pendiente = true;
      clearTimeout(reloj);
      reloj = setTimeout(buscarAhora, 80);
    });
    campo.addEventListener("keydown", alPulsar);
    campo.addEventListener("pointerdown", traerTeclado);
    campo.addEventListener("blur", () => campo.removeAttribute("inputmode"));
    lista.addEventListener("mousedown", (evento) => evento.preventDefault()); // el cursor se queda en el buscador
    lista.addEventListener("click", (evento) => {
      const opcion = evento.target.closest("[data-indice]");
      if (opcion) elegir(Number(opcion.dataset.indice));
    });
    lista.addEventListener("scroll", () => { // cerca del final, se dibujan más
      if (lista.scrollTop + lista.clientHeight > lista.scrollHeight - 400) dibujarHasta(dibujados + App.ajustes.filasSiigo);
    }, { passive: true });
    boton.addEventListener("click", actualizar);
    buscar("#hs-cerrar").addEventListener("click", () => hoja.close());
    hoja.addEventListener("click", (evento) => { if (evento.target === hoja && App.dom.fuera(hoja, evento)) hoja.close(); }); // toque en el fondo oscuro
    hoja.addEventListener("keydown", escribirConHoja);
    // Cerrada con ✕, Esc, el fondo o «atrás»: el producto deja de estar elegido. Si se cerró al girar la pantalla, sigue en el panel.
    hoja.addEventListener("close", () => { if (elegido >= 0 && enHoja()) elegir(-1); });
    [apilado, acostado].forEach((consulta) => consulta && consulta.addEventListener("change", cambioDeForma));
    App.tactil.alCambiar(cambioDeForma);
    App.vistas.alCambiar(alCambiarVista);
    [App.siigo, App.copiaSiigo, App.sincronizador].forEach((fuente) => fuente.alCambiar(() => {
      pintarCifra();
      if (App.vistas.esSiigo()) pintar();
    }));
    App.cambiosSiigo.alCambiar(pintarCorregir);
    pintarCifra();
  }

  function alCambiarVista() {
    const activa = App.vistas.esSiigo();
    entrada.setAttribute("aria-pressed", String(activa));
    if (!activa) {
      if (hoja.open) hoja.close();
      return;
    }
    pintar();
    // Pregunta a la hoja si hay un catálogo más nuevo; después de un error, siempre.
    App.siigo.revisar({ ya: Boolean(App.siigo.estado().error) });
  }

  /**
   * El cursor al buscador, con lo escrito seleccionado: lo que se escriba lo reemplaza.
   * sinTeclado: para un lector de códigos de barras (escribe como un teclado): no sale el del sistema.
   */
  function enfocar({ sinTeclado = false } = {}) {
    if (sinTeclado) campo.setAttribute("inputmode", "none");
    campo.focus();
    campo.select();
  }

  /** Tocar el buscador trae el teclado del sistema, aunque el lector haya escrito sin él. */
  function traerTeclado() {
    if (campo.getAttribute("inputmode") !== "none") return;
    campo.removeAttribute("inputmode");
    if (document.activeElement === campo) campo.blur(); // el toque lo vuelve a enfocar, ya con teclado
  }

  function catalogo() {
    const google = App.sincronizador.estado();
    return google.conectado ? App.copiaSiigo.de(google.url) : null;
  }

  /** Estado y botones; los resultados solo se rehacen si cambió el catálogo. */
  function pintar() {
    pintarEstado();
    if (catalogo() !== buscadoEn) buscarAhora({ mantener: true });
  }

  /** Cuántos productos tiene la copia, en el botón del panel. */
  function pintarCifra() {
    const actual = catalogo();
    cifra.textContent = actual ? App.numeros.abreviar(actual.productos.length) : "";
  }

  /* ---------- Estado ---------- */

  function pintarEstado() {
    const conectado = App.sincronizador.estado().conectado;
    const siigo = App.siigo.estado();
    const actual = catalogo();
    const [texto, tipo] = describir(conectado, siigo, actual);
    estadoTexto.textContent = texto;
    estadoTexto.dataset.tipo = tipo;
    // aria-disabled y no disabled: el botón no pierde el foco mientras descarga.
    boton.setAttribute("aria-disabled", String(conectado && siigo.fase !== "libre"));
    if (!conectado) boton.textContent = "Conectar Google Sheets";
    else boton.textContent = siigo.fase === "descargando" ? "Descargando de Siigo…" : "Actualizar desde Siigo";
    buscar("#siigo-revisar").hidden = !actual;
    const destino = actual ? App.google.enlaceSeguro(actual.enlace) : "";
    enlace.hidden = !destino;
    if (destino) enlace.href = destino;
  }

  function describir(conectado, siigo, actual) {
    if (!conectado) return ["Conecta Google Sheets para ver el catálogo de Siigo.", "ojo"];
    if (siigo.fase === "descargando") return ["Descargando de Siigo: tarda uno o dos minutos. Puedes volver al conteo mientras tanto.", "activo"];
    if (siigo.error) return [frase(siigo.error) + (actual ? " Se ve la copia del " + frase(fecha(actual.fecha)) : ""), "mal"]; // la hora ya acaba en «a. m.»
    if (actual) return [mostrar(actual.productos.length) + " productos · copia del " + fecha(actual.fecha), "bien"];
    if (!siigo.consultada) return ["Trayendo el catálogo de la hoja…", "activo"];
    return ["Tu hoja aún no tiene datos de Siigo: pulsa «Actualizar desde Siigo».", "ojo"];
  }

  async function actualizar() {
    if (boton.getAttribute("aria-disabled") === "true") return;
    if (!App.sincronizador.estado().conectado) {
      App.dialogos.abrirConexion();
      return;
    }
    try {
      const resumen = await App.siigo.actualizar();
      App.mensajes.bien("Siigo al día: " + mostrar(resumen.productos) + " productos", 5000);
    } catch (error) {
      if (!App.vistas.esSiigo()) App.mensajes.nota("Siigo: " + error.message, 9000); // en la vista ya lo dice arriba
    }
  }

  /* ---------- Buscar ---------- */

  function alPulsar(evento) {
    if (evento.isComposing || evento.altKey || evento.ctrlKey || evento.metaKey) return;
    if (Object.hasOwn(PASOS, evento.key)) {
      evento.preventDefault();
      if (pendiente) buscarAhora();
      if (encontrados.length) elegir(elegido + PASOS[evento.key]);
    } else if (evento.key === "Enter") {
      evento.preventDefault();
      if (pendiente) buscarAhora();
      // Con el dedo: si quedó uno solo (un código leído, por ejemplo) se abre; si no, se guarda el teclado para ver la lista.
      if (App.tactil.activo()) {
        if (encontrados.length === 1) elegir(0);
        else campo.blur();
      }
    } else if (evento.key === "Escape") {
      evento.preventDefault(); // con texto, Esc borra la búsqueda; sin texto, vuelve al conteo
      if (!campo.value) { App.vistas.ir("inventario"); return; }
      campo.value = "";
      buscarAhora();
    }
  }

  /** Sin texto, todo el catálogo. mantener: si llegó otro catálogo, sigue elegido el mismo producto. */
  function buscarAhora({ mantener = false } = {}) {
    clearTimeout(reloj);
    pendiente = false;
    const antes = mantener ? encontrados[elegido] : null;
    const actual = catalogo();
    buscadoEn = actual;
    encontrados = App.catalogo.buscar(actual, campo.value).productos;
    columnas = columnasDe(actual);
    cajaLista.dataset.bodegas = String(actual ? Math.min(actual.bodegas.length, BODEGAS_EN_LISTA) : 0);
    cajaLista.toggleAttribute("data-vacia", !encontrados.length);
    titulos.replaceChildren(...columnas.map((columna) => crear("span", { clase: columna.clase, texto: columna.titulo })));
    lista.replaceChildren();
    dibujados = 0;
    dibujarHasta(App.ajustes.filasSiigo);
    lista.scrollTop = 0;
    contar(actual);
    const mismo = antes ? encontrados.findIndex((p) => p.id === antes.id && p.codigo === antes.codigo) : -1;
    // Con el dedo el detalle sale al tocar un producto: así la lista tiene todo el alto.
    elegir(App.tactil.activo() ? mismo : Math.max(mismo, 0));
  }

  /** Agrega filas a la lista hasta tener «cantidad» (o todas). */
  function dibujarHasta(cantidad) {
    const hasta = Math.min(encontrados.length, cantidad);
    if (hasta <= dibujados) return;
    const tanda = document.createDocumentFragment();
    for (let i = dibujados; i < hasta; i++) tanda.append(opcion(encontrados[i], i));
    lista.append(tanda);
    dibujados = hasta;
  }

  /** Lo que se ve de cada producto en la lista. Todo lo demás, en el detalle. */
  function columnasDe(actual) {
    const bodegas = actual ? actual.bodegas.slice(0, BODEGAS_EN_LISTA) : [];
    const conPrecio = Boolean(actual && actual.listas.length);
    return [
      { titulo: "Código", clase: "c-codigo", valor: (p) => p.codigo },
      { titulo: "Producto", clase: "c-nombre", valor: (p) => (p.activo === "No" ? [p.nombre, crear("small", { texto: "Inactivo" })] : p.nombre) },
      { titulo: "Referencia", clase: "c-referencia", valor: (p) => p.referencia },
      { titulo: "Disponible", clase: "c-numero c-disponible", valor: (p) => cantidad(p.disponible) },
      ...bodegas.map((bodega, k) => ({ titulo: bodega.nombre, clase: "c-numero c-bodega", valor: (p) => cantidad(p.bodegas[k]) })),
      { titulo: conPrecio ? "Precio" : "", clase: "c-numero c-precio", valor: (p) => (conPrecio ? dinero(p.precios[0]) : "") }
    ];
  }

  function opcion(producto, i) {
    const nodo = crear("li", {
      id: "siigo-opcion-" + i, role: "option", "aria-selected": "false", "data-indice": i,
      clase: "siigo-fila" + (producto.activo === "No" ? " inactivo" : "")
    });
    columnas.forEach((columna) => nodo.append(crear("span", { clase: columna.clase }, ...[].concat(columna.valor(producto)))));
    return nodo;
  }

  /** Cuántos se ven, debajo de la lista. */
  function contar(actual) {
    const texto = campo.value.trim();
    const total = encontrados.length;
    const productos = total === 1 ? "1 producto" : mostrar(total) + " productos";
    let aviso;
    if (!actual) aviso = "Aquí se verán los productos de Siigo"; // arriba dice por qué aún no están
    else if (!total) aviso = texto ? "Nada coincide con «" + texto + "»" : "La copia de Siigo no tiene productos";
    else if (!texto) aviso = "Todos: " + productos + ", por código. Busca arriba por nombre, código o referencia";
    else aviso = productos;
    cuenta.textContent = aviso;
  }

  function elegir(indice) {
    const anterior = buscar('[aria-selected="true"]', lista);
    if (anterior) anterior.setAttribute("aria-selected", "false");
    if (!encontrados.length || indice < 0) {
      elegido = -1;
      campo.removeAttribute("aria-activedescendant");
      pintarDetalle(null);
      return;
    }
    elegido = Math.max(0, Math.min(encontrados.length - 1, indice));
    if (elegido >= dibujados) dibujarHasta(elegido + App.ajustes.filasSiigo); // bajó con las flechas más allá de lo dibujado
    const nodo = lista.children[elegido];
    nodo.setAttribute("aria-selected", "true");
    campo.setAttribute("aria-activedescendant", nodo.id);
    pintarDetalle(encontrados[elegido]);
    nodo.scrollIntoView({ block: "nearest" }); // después del detalle: en el celular, al salir el detalle la lista se achica
  }

  /* ---------- Detalle: en el panel de al lado o en una hoja que sube ---------- */

  /** Con el dedo y la lista a todo el ancho, el producto sube en una hoja aparte: debajo de la lista se confundía con ella. */
  function enHoja() {
    return App.tactil.activo() && Boolean(apilado && apilado.matches) && !(acostado && acostado.matches);
  }

  function pintarDetalle(producto) {
    const enLaHoja = Boolean(producto) && enHoja() && App.vistas.esSiigo();
    if (!enLaHoja && hoja.open) hoja.close();
    detalle.toggleAttribute("data-vacio", !producto || enLaHoja);
    if (!producto || enLaHoja) {
      detalle.replaceChildren(crear("p", { clase: "siigo-sin-eleccion", texto: "Aquí se ven las existencias y los precios del producto elegido." }));
    }
    if (!producto) return;
    const destino = enLaHoja ? hojaCuerpo : detalle;
    destino.replaceChildren(...contenido(producto, enLaHoja));
    destino.scrollTop = 0; // cada producto se ve desde arriba
    if (enLaHoja) hojaPie.replaceChildren(...acciones(producto)); // en la hoja, los botones quedan fijos abajo
    if (enLaHoja && !hoja.open) abrirHoja();
  }

  function abrirHoja() {
    if (document.activeElement === campo) campo.blur(); // si no, al cerrar la hoja el foco vuelve al buscador y sale el teclado
    hoja.showModal();
    hojaTitulo.focus({ preventScroll: true });
  }

  /** Se giró la pantalla o cambió su tamaño: el producto elegido pasa de la hoja al panel de al lado, o al revés. */
  function cambioDeForma() {
    if (elegido < 0) return;
    if (enHoja() && !App.vistas.esSiigo()) elegir(-1); // la hoja no sale sola encima del conteo
    else pintarDetalle(encontrados[elegido]);
  }

  /** Con la hoja abierta, escribir (o leer un código de barras) cierra la hoja y vuelve a buscar. */
  function escribirConHoja(evento) {
    const tecla = String(evento.key || "");
    if (evento.isComposing || evento.ctrlKey || evento.metaKey || evento.altKey || tecla.length !== 1 || tecla === " ") return;
    hoja.close();
    enfocar({ sinTeclado: true }); // la tecla cae en el buscador
  }

  /**
   * Lo que se ve de un producto: el recuadro de la foto con el nombre, el precio en grande, las existencias y, en el panel, los botones.
   * En la hoja, el nombre la titula y los botones van fijos abajo (hs-pie). En la tableta, el precio y las existencias van lado a lado.
   */
  function contenido(producto, enLaHoja) {
    const actual = buscadoEn;
    const claves = [["Código", producto.codigo], ["Ref.", producto.referencia], ["Barras", producto.barras]].filter(([, valor]) => valor);
    const nodos = [];
    if (App.tactil.activo() && !enLaHoja) {
      const cerrar = crear("button", { clase: "cerrar siigo-cerrar", type: "button", "aria-label": "Cerrar el detalle" }, App.dom.icono("cerrar"));
      cerrar.addEventListener("click", () => elegir(-1));
      nodos.push(cerrar);
    }
    nodos.push(
      crear("div", { clase: "siigo-cabeza" }, foto(),
        crear("div", { clase: "siigo-titulo" },
          crear(enLaHoja ? "h2" : "h3", { id: enLaHoja ? "hs-nombre" : null, texto: producto.nombre || "(sin nombre)" }),
          crear("p", { clase: "siigo-claves" }, ...claves.map(([nombre, valor]) => crear("span", {}, nombre + " ", crear("b", { texto: valor })))))),
      crear("div", { clase: "siigo-resumen" },
        ...(actual.listas.length ? [precio(producto, actual)] : []),
        crear("section", { clase: "siigo-existencias", "aria-label": "Existencias" }, crear("h4", { texto: "Existencias" }), existencias(producto, actual))),
      ...(enLaHoja ? [] : [crear("div", { clase: "siigo-acciones" }, ...acciones(producto))]),
      pares("datos", [["Grupo", producto.grupo], ["Tipo", producto.tipo], ["Unidad", producto.unidad], ["Activo", producto.activo],
        ["Controla inventario", producto.controla], ["Marca", producto.marca], ["Modelo", producto.modelo],
        ["Creado", fecha(producto.creado)], ["Última modificación", fecha(producto.modificado)]].filter(([, valor]) => valor)),
      corregir(producto)
    );
    return nodos;
  }

  /** Corregir su nombre, referencia, marca o código de barras: se guarda en este equipo y pasa a Siigo con su plantilla. */
  function corregir(producto) {
    const guardada = App.correcciones.tieneCambios(App.cambiosSiigo.de(producto.codigo));
    const boton = crear("button", { clase: "boton", type: "button" }, App.dom.icono("editar"), crear("span", { texto: guardada ? "Ver la corrección" : "Corregir datos" }));
    boton.addEventListener("click", () => App.vistaCorreccion.abrir({ producto }));
    return crear("div", { clase: "siigo-corregir", "data-codigo": producto.codigo }, boton,
      ...(guardada ? [crear("small", { texto: "Corrección guardada, falta pasarla a Siigo" })] : []));
  }

  /** Al guardar o quitar una corrección, el botón de la ficha abierta lo dice. */
  function pintarCorregir() {
    const copia = App.frente.catalogo();
    document.querySelectorAll(".siigo-corregir").forEach((caja) => {
      const producto = copia && App.catalogo.porCodigo(copia, caja.dataset.codigo);
      if (producto) caja.replaceWith(corregir(producto));
    });
  }

  /** Siigo no guarda fotos de los productos: en su lugar, un recuadro con la caja. */
  function foto() {
    return crear("div", { clase: "siigo-foto", "aria-hidden": "true" }, App.dom.icono("caja"), crear("span", { texto: "Sin foto" }));
  }

  /** El precio, grande como en la etiqueta: el de la primera lista que lo tenga; las demás listas, debajo. */
  function precio(producto, actual) {
    const iva = [{ "Sí": "IVA incluido", "No": "Sin IVA" }[producto.conIva], producto.impuestos].filter(Boolean).join(" · ");
    const listas = actual.listas.map((lista, k) => ({ nombre: lista.nombre, valor: producto.precios[k] }));
    const principal = listas.find((lista) => lista.valor !== null && lista.valor !== undefined);
    if (!principal) {
      return crear("section", { clase: "siigo-precio", "aria-label": "Precio", "data-sin": "" },
        crear("p", { clase: "sp-rotulo", texto: "Precio" }),
        crear("p", { clase: "sp-valor", texto: "Sin precio en Siigo" }));
    }
    const otras = listas.filter((lista) => lista !== principal);
    return crear("section", { clase: "siigo-precio", "aria-label": "Precio" },
      crear("p", { clase: "sp-rotulo", texto: principal.nombre }),
      crear("p", { clase: "sp-valor" }, crear("span", { clase: "sp-signo", texto: "$" }), mostrar(principal.valor)),
      ...(iva ? [crear("p", { clase: "sp-nota", texto: iva })] : []),
      ...(otras.length ? [pares("sp-otros", otras.map((lista) => [lista.nombre, dinero(lista.valor)]))] : []));
  }

  /** Lo disponible y cada bodega. En cero o menos, «Agotado». */
  function existencias(producto, actual) {
    const lista = pares("cantidades", [["Disponible", cantidad(producto.disponible)], ...actual.bodegas.map((bodega, k) => [bodega.nombre, cantidad(producto.bodegas[k])])]);
    if (producto.disponible !== null && producto.disponible <= 0) {
      const disponible = lista.firstElementChild;
      disponible.toggleAttribute("data-agotado", true);
      buscar("dd", disponible).append(crear("small", { texto: "Agotado" }));
    }
    return lista;
  }

  /** Contar este producto y, si hay cámara, escanear otro: el principal es seguir escaneando. Rótulos cortos: caben dos en un celular. */
  function acciones(producto) {
    const contado = producto.codigo && App.inventario.todos().find((p) => p.siigo === producto.codigo);
    const escanear = Boolean(App.camara && App.camara.disponible());
    const contar = crear("button", { clase: "boton" + (escanear ? "" : " principal"), type: "button",
      title: contado ? "Ya contado: " + mostrar(contado.stock) + ". Corregir el conteo" : "Contar este producto" },
      App.dom.icono("caja"), crear("span", { texto: contado ? "Corregir (" + mostrar(contado.stock) + ")" : "Contar" }));
    contar.addEventListener("click", () => contarProducto(producto));
    if (!escanear) return [contar];
    const otro = crear("button", { clase: "boton principal", type: "button" }, App.dom.icono("escanear"), crear("span", { texto: "Escanear otro" }));
    otro.addEventListener("click", escanearOtro);
    return [contar, otro];
  }

  /** Al conteo, con este producto: con el dedo se abre su hoja de conteo; con teclado, la fila nueva. */
  function contarProducto(producto) {
    if (hoja.open) hoja.close();
    if (App.tactil.activo()) App.vistas.cambiar("inventario");
    else App.vistas.ir("inventario");
    App.sugerencias.contar(producto);
  }

  function escanearOtro() {
    if (hoja.open) hoja.close();
    App.camara.abrir();
  }

  /**
   * Un producto que leyó la cámara: se busca lo leído y queda elegido (con el dedo y la lista a todo el ancho, en su hoja).
   * Sin producto (varios tienen ese código), queda la lista para elegir.
   */
  function verLeido(producto, texto) {
    campo.value = texto;
    buscarAhora();
    let indice = producto ? encontrados.indexOf(producto) : -1;
    if (producto && indice < 0) { // se encontró como UPC-A ↔ EAN-13: se busca por su código
      campo.value = producto.codigo;
      buscarAhora();
      indice = encontrados.indexOf(producto);
    }
    if (indice >= 0) elegir(indice);
    if (!App.tactil.activo()) enfocar();
  }

  function pares(clase, filas) {
    return crear("dl", { clase: "siigo-pares " + clase },
      ...filas.map(([nombre, valor]) => crear("div", {}, crear("dt", { texto: nombre }), crear("dd", { texto: valor }))));
  }

  function cantidad(numero) { return numero === null || numero === undefined ? "—" : mostrar(numero); }
  function dinero(numero) { return numero === null || numero === undefined ? "—" : "$" + mostrar(numero); }
  function frase(texto) { return /[.!?…]$/.test(texto) ? texto : texto + "."; }

  function fecha(iso) {
    const valor = iso ? new Date(iso) : null;
    return valor && !Number.isNaN(valor.getTime()) ? fechas.format(valor) : "";
  }

  App.vistaSiigo = { montar, enfocar, verLeido };
})(globalThis.App = globalThis.App || {});
