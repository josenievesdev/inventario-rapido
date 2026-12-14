/*
 * Productos: el buscador superior y la casilla Producto comparten el selector del catálogo descargado.
 * Con el dedo (App.tactil), tocar un producto abre la hoja de conteo; la tecla Buscar del teclado del sistema
 * cuenta de una vez lo exacto (un código, o lo que entrega un lector de barras) y, si no, cierra el teclado
 * para recorrer la lista. Al guardar, se vuelve a la misma lista: así se cuenta una familia de productos seguida.
 */
(function (App) {
  "use strict";

  const { crear } = App.dom;
  const { mostrar } = App.numeros;
  const TANDA = 30;
  let buscador, nombre, campo, lista, ayuda, nuevo, barra, copiaConsultada;
  let nombreAlEntrar = "";
  let encontrados = [];
  let contados = new Map(); // código Siigo → producto ya contado, para marcarlo en la lista
  let dibujados = 0;
  let elegido = -1;
  let reloj = 0;
  let pendiente = false;
  let consultaActiva = false;
  let fijada = false;   // con el dedo: la lista sigue abierta sin el teclado del sistema, para recorrerla
  let recorrer = null;  // { indice, desplazado }: la lista a la que se vuelve al cerrar la hoja de conteo

  function montar() {
    buscador = App.dom.buscar("#buscar");
    nombre = App.celdas.enFila(App.captura.fila(), "nombre");
    barra = App.dom.buscar("#barra-abajo");
    campo = buscador;
    lista = crear("ul", { id: "sugerencias", clase: "sugerencias", role: "listbox", "aria-label": "Productos de Siigo para contar", hidden: true });
    ayuda = crear("li", { clase: "sugerencias-ayuda", role: "presentation" });
    nuevo = crear("li", { id: "sugerencia-nueva", clase: "sugerencia-nueva", role: "option", "aria-selected": "false", "data-nuevo": "" });
    buscador.parentElement.append(lista);
    [buscador, nombre].forEach(vincular);
    buscador.addEventListener("click", () => { if (lista.hidden) buscar(); });
    buscador.addEventListener("pointerdown", traerTeclado);
    App.dom.buscar("#buscar-limpiar").addEventListener("click", limpiar);
    lista.addEventListener("mousedown", (evento) => evento.preventDefault()); // el cursor se queda en la casilla
    lista.addEventListener("click", (evento) => {
      if (pendiente) return;
      if (evento.target.closest("[data-nuevo]")) { contarNuevo(); return; }
      const opcion = evento.target.closest("[data-indice]");
      if (opcion) usar(encontrados[Number(opcion.dataset.indice)]);
    });
    lista.addEventListener("scroll", () => {
      if (!lista.hidden && campo === buscador && lista.scrollTop + lista.clientHeight >= lista.scrollHeight - 100) dibujarHasta(dibujados + TANDA);
    }, { passive: true });
    // La lista fijada se cierra al tocar fuera del buscador.
    document.addEventListener("pointerdown", (evento) => { if (fijada && !buscador.parentElement.contains(evento.target)) cerrar(); });
    (window.visualViewport || window).addEventListener("resize", ajustarAlto); // el teclado del sistema se abrió o se cerró
    App.hojaConteo.alCerrar(volverALista);
    App.inventario.alCambiar(() => { if (fijada) repintar(); }); // se borró o corrigió un conteo: cambian las marcas «✓ Contado»
    [App.copiaSiigo, App.sincronizador].forEach((fuente) => fuente.alCambiar(() => {
      if (consultaActiva && copiaConsultada !== App.frente.catalogo()) buscar();
    }));
  }

  function vincular(entrada) {
    entrada.setAttribute("role", "combobox");
    entrada.setAttribute("aria-autocomplete", "list");
    entrada.setAttribute("aria-controls", lista.id);
    entrada.setAttribute("aria-expanded", "false");
    entrada.addEventListener("focus", () => {
      campo = entrada;
      fijada = false;
      campo.parentElement.append(lista);
      if (campo === nombre) nombreAlEntrar = nombre.value;
      else if (campo.value.trim()) buscar();
    });
    entrada.addEventListener("input", () => {
      consultaActiva = pendiente = true;
      recorrer = null;
      clearTimeout(reloj);
      reloj = setTimeout(buscar, 60);
    });
    entrada.addEventListener("keydown", alPulsar);
    entrada.addEventListener("blur", () => {
      if (entrada === buscador) buscador.removeAttribute("inputmode");
      if (!fijada) cerrar();
    });
  }

  function tactil() { return campo === buscador && App.tactil.activo(); }

  function buscar() {
    clearTimeout(reloj);
    pendiente = false;
    const texto = campo.value.trim();
    const principal = campo === buscador;
    const dedo = tactil();
    consultaActiva = principal || texto.length >= 2;
    copiaConsultada = App.frente.catalogo();
    encontrados = consultaActiva ? App.catalogo.buscar(copiaConsultada, texto, principal ? Infinity : 6).productos : [];
    contados = new Map(App.inventario.todos().filter((p) => p.siigo).map((p) => [p.siigo, p]));
    ayuda.textContent = encontrados.length ? (dedo ? cuantos(encontrados.length) + " de Siigo. Toca uno para contarlo."
      : principal ? "Enter: contar este producto (si ya está contado, vas a su fila) · Esc: cerrar" : "Enter: usar este · Tab: seguir sin Siigo · Esc: cerrar")
      : !copiaConsultada ? "La copia del catálogo de Siigo aún no está disponible en este equipo."
      : texto ? "Ningún producto de Siigo coincide con «" + texto + "»." : "El catálogo de Siigo está vacío.";
    // Con el dedo no hay fila nueva: lo que no está en Siigo se cuenta desde aquí.
    nuevo.replaceChildren(
      crear("span", { clase: "sugerencia-nombre", texto: "Contar «" + texto + "» sin Siigo" }),
      crear("small", { texto: "Producto nuevo, sin código de Siigo" }),
      crear("b", { "aria-hidden": "true", texto: "+" }));
    lista.replaceChildren(...(dedo && texto ? [nuevo] : []), ayuda);
    dibujados = 0;
    elegido = -1;
    dibujarHasta(TANDA);
    lista.hidden = !principal && !encontrados.length;
    lista.scrollTop = 0;
    campo.setAttribute("aria-expanded", String(!lista.hidden));
    // Con el dedo solo queda marcado lo exacto: es lo que la tecla Buscar cuenta de una vez.
    elegir(encontrados.length && (!dedo || exacto(encontrados[0], texto)) ? 0 : -1);
    ajustarAlto();
  }

  function cuantos(n) { return n === 1 ? "1 producto" : mostrar(n) + " productos"; }

  /** El texto es el código, la referencia o el código de barras del producto: lo que entrega un lector de barras. */
  function exacto(producto, texto) {
    const clave = App.catalogo.clave(texto);
    return Boolean(clave) && [producto.codigo, producto.referencia, producto.barras].some((valor) => App.catalogo.clave(valor) === clave);
  }

  function dibujarHasta(cantidad) {
    const hasta = Math.min(cantidad, encontrados.length);
    if (dibujados >= hasta) return;
    const tanda = document.createDocumentFragment();
    while (dibujados < hasta) { tanda.append(opcion(encontrados[dibujados], dibujados)); dibujados++; }
    lista.insertBefore(tanda, nuevo.isConnected ? nuevo : ayuda);
  }

  function opcion(producto, i) {
    const datos = [producto.codigo, producto.referencia].filter(Boolean).join(" · ");
    const stock = producto.disponible === null ? "—" : mostrar(producto.disponible);
    const contado = contados.get(producto.codigo);
    const cifra = contado
      ? crear("b", { clase: "ya-contado", texto: "✓ Contado: " + mostrar(contado.stock), title: "Ya está contado en la fila " + contado.codigo })
      : crear("b", { texto: campo === buscador ? "En Siigo: " + stock : stock, title: "Stock en Siigo" });
    return crear("li", { id: "sugerencia-" + i, role: "option", "aria-selected": "false", "data-indice": i },
      crear("span", { clase: "sugerencia-nombre", texto: producto.nombre }),
      crear("small", { texto: datos }),
      cifra);
  }

  function elegir(indice, desplazar = false) {
    if (elegido >= 0) lista.children[elegido].setAttribute("aria-selected", "false");
    elegido = indice;
    if (campo === buscador && App.ficha) App.ficha.verSiigo(indice < 0 ? null : encontrados[indice]); // la ficha muestra el resaltado
    if (indice < 0) { campo.removeAttribute("aria-activedescendant"); return; }
    if (indice >= dibujados) dibujarHasta(indice + TANDA);
    const nodo = lista.children[indice];
    nodo.setAttribute("aria-selected", "true");
    campo.setAttribute("aria-activedescendant", nodo.id);
    if (desplazar) nodo.scrollIntoView({ block: "nearest" });
  }

  function cerrar() {
    clearTimeout(reloj);
    pendiente = false;
    consultaActiva = false;
    fijada = false;
    lista.hidden = true;
    campo.setAttribute("aria-expanded", "false");
    elegir(-1);
    encontrados = [];
    copiaConsultada = null;
  }

  function alPulsar(evento) {
    if (evento.isComposing || evento.altKey || evento.ctrlKey || evento.metaKey || evento.shiftKey) return;
    const tecla = evento.key;
    if (!["Escape", "Enter", "ArrowDown", "ArrowUp"].includes(tecla)) return;
    const principal = campo === buscador;
    const abrir = principal && lista.hidden && !pendiente;
    if (tecla !== "Escape" && (pendiente || abrir)) buscar(); // incluye lectores de barras que envían Enter enseguida
    if (lista.hidden && !principal) { if (tecla === "Escape") cerrar(); return; }
    evento.preventDefault();
    evento.stopPropagation();
    if (tecla === "Escape") {
      if (principal) campo.value = "";
      cerrar();
    } else if (tecla === "Enter" && tactil()) {
      if (!evento.repeat) entrar();
    } else if (elegido >= 0 && tecla === "Enter") {
      if (!abrir && !evento.repeat) usar(encontrados[elegido]); // el primer Enter en el buscador vacío solo abre la lista
    } else if (tecla !== "Enter" && encontrados.length && !abrir) {
      const siguiente = elegido < 0 ? 0 : elegido + (tecla === "ArrowDown" ? 1 : -1);
      const n = encontrados.length;
      elegir(principal ? Math.max(0, Math.min(siguiente, n - 1)) : (siguiente + n) % n, true);
    }
  }

  /** La tecla Buscar con el dedo: lo exacto (o lo único) se cuenta; si no, se cierra el teclado y queda la lista. */
  function entrar() {
    if (elegido >= 0) usar(encontrados[elegido]);
    else if (encontrados.length === 1) usar(encontrados[0]);
    else if (!lista.hidden) { fijada = true; buscador.blur(); ajustarAlto(); } // vuelve la barra de abajo: la lista llega hasta ella
  }

  /** Llena la fila con el producto de Siigo; si ya está contado, lleva a esa fila. Con el dedo, abre la hoja de conteo. */
  function usar(producto) {
    const principal = campo === buscador;
    if (principal && App.tactil.activo()) {
      const indice = encontrados.indexOf(producto);
      recorrer = encontrados.length > 1 && buscador.value.trim() ? { indice, desplazado: lista.scrollTop } : null;
      cerrar();
      if (!recorrer) buscador.value = "";
      buscador.blur(); // se va el teclado del sistema
      App.hojaConteo.abrirSiigo(producto);
      return;
    }
    cerrar();
    if (principal) buscador.value = "";
    const contado = producto.codigo && App.inventario.todos().find((p) => p.siigo === producto.codigo);
    if (contado) {
      if (!principal) App.captura.llenar({ nombre: nombreAlEntrar });
      App.mensajes.nota("Ya contado: " + contado.codigo + ". Corrige la cantidad y pulsa Enter.");
      App.tabla.irA(contado.id, "stock");
      return;
    }
    const fila = App.captura.fila();
    const valor = (clave) => App.celdas.enFila(fila, clave).value.trim();
    const codigoAnterior = valor("siigo");
    const otroProducto = codigoAnterior ? codigoAnterior !== producto.codigo : principal && Boolean(valor("nombre"));
    if (otroProducto && valor("stock")) {
      if (!principal) App.captura.llenar({ nombre: nombreAlEntrar });
      App.mensajes.nota("Guarda o vacía el conteo actual antes de elegir otro producto.");
      App.celdas.enfocar(App.celdas.enFila(fila, "stock"));
      return;
    }
    const datos = { nombre: producto.nombre.slice(0, 120), siigo: producto.codigo };
    if (otroProducto) datos.precioCompra = null;
    if (otroProducto || !valor("sku")) datos.sku = producto.referencia || "";
    if (otroProducto || !valor("precioVenta")) datos.precioVenta = producto.precios[0] ?? null;
    App.captura.llenar(datos, "stock");
  }

  /** Con el dedo: lo escrito no está en Siigo (o no se encontró) y se cuenta como producto nuevo. */
  function contarNuevo() {
    const texto = buscador.value;
    recorrer = null;
    cerrar();
    buscador.value = "";
    buscador.blur();
    App.hojaConteo.abrirNuevo(texto);
  }

  /** Al cerrar la hoja de conteo, de vuelta a la lista que se estaba recorriendo, donde se iba. */
  function volverALista() {
    const donde = recorrer;
    recorrer = null;
    if (!donde || !App.tactil.activo() || App.vistas.esSiigo() || !buscador.value.trim()) return;
    campo = buscador;
    buscador.parentElement.append(lista);
    buscar();
    dibujarHasta(donde.indice + TANDA);
    lista.scrollTop = donde.desplazado;
    fijada = true;
  }

  /** La misma lista otra vez, sin perder por dónde se iba. */
  function repintar() {
    const { scrollTop } = lista;
    const hasta = dibujados;
    buscar();
    dibujarHasta(hasta);
    lista.scrollTop = scrollTop;
  }

  /** El botón ✕ del buscador (pantallas táctiles). */
  function limpiar() {
    buscador.value = "";
    recorrer = null;
    cerrar();
    if (!App.tactil.activo()) buscador.focus();
  }

  /** Con el dedo, la lista llega hasta el teclado del sistema o hasta la barra de abajo, no más. */
  function ajustarAlto() {
    if (lista.hidden || !tactil()) { lista.style.removeProperty("--alto-libre"); return; }
    const visible = window.visualViewport ? window.visualViewport.height : window.innerHeight;
    const piso = barra && barra.offsetParent ? Math.min(visible, barra.getBoundingClientRect().top) : visible;
    lista.style.setProperty("--alto-libre", Math.max(180, Math.floor(piso - lista.getBoundingClientRect().top - 10)) + "px");
  }

  /** Tras escribir con un lector de barras sin el teclado del sistema, tocar el buscador lo vuelve a traer. */
  function traerTeclado() {
    if (buscador.getAttribute("inputmode") !== "none") return;
    buscador.removeAttribute("inputmode");
    if (document.activeElement === buscador) buscador.blur(); // el toque lo vuelve a enfocar, ya con teclado
  }

  /** sinTeclado: para un lector de códigos de barras (escribe como un teclado): no sale el del sistema. */
  function enfocar({ sinTeclado = false } = {}) {
    if (sinTeclado) buscador.setAttribute("inputmode", "none");
    buscador.focus();
    buscador.select();
  }

  /** Un código que entregó el lector mientras había otra cosa en pantalla: se busca y, si es exacto, se abre. */
  function leer(codigo) {
    enfocar({ sinTeclado: true });
    buscador.value = codigo;
    recorrer = null;
    buscar();
    entrar();
  }

  /** Un producto que leyó la cámara: con el dedo, su hoja de conteo; con teclado, la fila nueva (o su fila, si ya está contado). */
  function contar(producto) {
    cerrar();
    campo = buscador;
    recorrer = null;
    usar(producto);
  }

  /** Varios productos con el mismo código: la lista, para elegir. Con el dedo queda abierta sin el teclado del sistema. */
  function mostrarLista(texto) {
    enfocar({ sinTeclado: true });
    buscador.value = texto;
    recorrer = null;
    buscar();
    if (!App.tactil.activo()) return;
    elegir(-1);
    fijada = true;
    buscador.blur();
    ajustarAlto();
  }

  App.sugerencias = { montar, cerrar, enfocar, leer, contar, mostrarLista };
})(globalThis.App = globalThis.App || {});
