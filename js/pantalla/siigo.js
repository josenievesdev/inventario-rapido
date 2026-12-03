/*
 * Vista de Siigo en la zona principal (F2 o «Siigo» en el panel): todo el catálogo, buscar en él y ver un producto.
 * Solo consulta: no cambia nada aquí ni en Siigo.
 */
(function (App) {
  "use strict";

  const { buscar, crear } = App.dom;
  const { mostrar } = App.numeros;
  const fechas = new Intl.DateTimeFormat("es-CO", { dateStyle: "medium", timeStyle: "short" });
  const PASOS = { ArrowDown: 1, ArrowUp: -1, PageDown: 10, PageUp: -10 };
  const BODEGAS_EN_LISTA = 3; // las demás se ven en el detalle
  let campo, titulos, lista, cajaLista, cuenta, detalle, estadoTexto, boton, enlace, entrada, cifra;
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
    entrada.addEventListener("click", () => App.vistas.ir("siigo"));
    campo.addEventListener("input", () => {
      pendiente = true;
      clearTimeout(reloj);
      reloj = setTimeout(buscarAhora, 80);
    });
    campo.addEventListener("keydown", alPulsar);
    lista.addEventListener("mousedown", (evento) => evento.preventDefault()); // el cursor se queda en el buscador
    lista.addEventListener("click", (evento) => {
      const opcion = evento.target.closest("[data-indice]");
      if (opcion) elegir(Number(opcion.dataset.indice));
    });
    lista.addEventListener("scroll", () => { // cerca del final, se dibujan más
      if (lista.scrollTop + lista.clientHeight > lista.scrollHeight - 400) dibujarHasta(dibujados + App.ajustes.filasSiigo);
    }, { passive: true });
    boton.addEventListener("click", actualizar);
    App.vistas.alCambiar(alCambiarVista);
    [App.siigo, App.copiaSiigo, App.sincronizador].forEach((fuente) => fuente.alCambiar(() => {
      pintarCifra();
      if (App.vistas.esSiigo()) pintar();
    }));
    pintarCifra();
  }

  function alCambiarVista() {
    const activa = App.vistas.esSiigo();
    entrada.setAttribute("aria-pressed", String(activa));
    if (!activa) return;
    pintar();
    // Pregunta a la hoja si hay un catálogo más nuevo; después de un error, siempre.
    App.siigo.revisar({ ya: Boolean(App.siigo.estado().error) });
  }

  /** El cursor al buscador, con lo escrito seleccionado: lo que se escriba lo reemplaza. */
  function enfocar() {
    campo.focus();
    campo.select();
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
    elegir(Math.max(mismo, 0));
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
    if (!encontrados.length) {
      elegido = -1;
      campo.removeAttribute("aria-activedescendant");
      pintarDetalle(null);
      return;
    }
    elegido = Math.max(0, Math.min(encontrados.length - 1, indice));
    if (elegido >= dibujados) dibujarHasta(elegido + App.ajustes.filasSiigo); // bajó con las flechas más allá de lo dibujado
    const nodo = lista.children[elegido];
    nodo.setAttribute("aria-selected", "true");
    nodo.scrollIntoView({ block: "nearest" });
    campo.setAttribute("aria-activedescendant", nodo.id);
    pintarDetalle(encontrados[elegido]);
  }

  /* ---------- Detalle ---------- */

  function pintarDetalle(producto) {
    detalle.toggleAttribute("data-vacio", !producto);
    detalle.scrollTop = 0; // cada producto se ve desde arriba
    if (!producto) {
      detalle.replaceChildren(crear("p", { clase: "siigo-sin-eleccion", texto: "Aquí se ven las existencias y los precios del producto elegido." }));
      return;
    }
    const actual = buscadoEn;
    const claves = [["Código", producto.codigo], ["Ref.", producto.referencia], ["Barras", producto.barras]].filter(([, valor]) => valor);
    const iva = [{ "Sí": "Con IVA incluido", "No": "Sin IVA" }[producto.conIva], producto.impuestos].filter(Boolean).join(" · ");
    detalle.replaceChildren(
      crear("h3", { texto: producto.nombre || "(sin nombre)" }),
      crear("p", { clase: "siigo-claves" }, ...claves.map(([nombre, valor]) => crear("span", {}, nombre + " ", crear("b", { texto: valor })))),
      crear("h4", { texto: "Existencias" }),
      pares("cantidades", [["Disponible", cantidad(producto.disponible)], ...actual.bodegas.map((bodega, k) => [bodega.nombre, cantidad(producto.bodegas[k])])]),
      ...(actual.listas.length ? [
        crear("h4", {}, "Precios", ...(iva ? [crear("small", { texto: iva })] : [])),
        pares("cantidades", actual.listas.map((lista, k) => [lista.nombre, dinero(producto.precios[k])]))
      ] : []),
      pares("datos", [["Grupo", producto.grupo], ["Tipo", producto.tipo], ["Unidad", producto.unidad], ["Activo", producto.activo],
        ["Controla inventario", producto.controla], ["Marca", producto.marca], ["Modelo", producto.modelo],
        ["Creado", fecha(producto.creado)], ["Última modificación", fecha(producto.modificado)]].filter(([, valor]) => valor))
    );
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

  App.vistaSiigo = { montar, enfocar };
})(globalThis.App = globalThis.App || {});
