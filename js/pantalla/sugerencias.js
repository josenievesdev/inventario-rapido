/* Productos: el buscador superior y la casilla Producto comparten el selector del catálogo descargado. */
(function (App) {
  "use strict";

  const { crear } = App.dom;
  const { mostrar } = App.numeros;
  const TANDA = 30;
  let buscador, nombre, campo, lista, ayuda, copiaConsultada;
  let nombreAlEntrar = "";
  let encontrados = [];
  let contados = new Map(); // código Siigo → producto ya contado, para marcarlo en la lista
  let dibujados = 0;
  let elegido = -1;
  let reloj = 0;
  let pendiente = false;
  let consultaActiva = false;

  function montar() {
    buscador = App.dom.buscar("#buscar");
    nombre = App.celdas.enFila(App.captura.fila(), "nombre");
    campo = buscador;
    lista = crear("ul", { id: "sugerencias", clase: "sugerencias", role: "listbox", "aria-label": "Productos de Siigo para contar", hidden: true });
    ayuda = crear("li", { clase: "sugerencias-ayuda", role: "presentation" });
    buscador.parentElement.append(lista);
    [buscador, nombre].forEach(vincular);
    buscador.addEventListener("click", () => { if (lista.hidden) buscar(); });
    lista.addEventListener("mousedown", (evento) => evento.preventDefault()); // el cursor se queda en la casilla
    lista.addEventListener("click", (evento) => {
      const opcion = evento.target.closest("[data-indice]");
      if (opcion && !pendiente) usar(encontrados[Number(opcion.dataset.indice)]);
    });
    lista.addEventListener("scroll", () => {
      if (!lista.hidden && campo === buscador && lista.scrollTop + lista.clientHeight >= lista.scrollHeight - 100) dibujarHasta(dibujados + TANDA);
    }, { passive: true });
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
      campo.parentElement.append(lista);
      if (campo === nombre) nombreAlEntrar = nombre.value;
      else if (campo.value.trim()) buscar();
    });
    entrada.addEventListener("input", () => {
      consultaActiva = pendiente = true;
      clearTimeout(reloj);
      reloj = setTimeout(buscar, 60);
    });
    entrada.addEventListener("keydown", alPulsar);
    entrada.addEventListener("blur", cerrar);
  }

  function buscar() {
    clearTimeout(reloj);
    pendiente = false;
    const texto = campo.value.trim();
    const principal = campo === buscador;
    consultaActiva = principal || texto.length >= 2;
    copiaConsultada = App.frente.catalogo();
    encontrados = consultaActiva ? App.catalogo.buscar(copiaConsultada, texto, principal ? Infinity : 6).productos : [];
    contados = new Map(App.inventario.todos().filter((p) => p.siigo).map((p) => [p.siigo, p]));
    ayuda.textContent = encontrados.length ? (principal ? "Enter: contar este producto (si ya está contado, vas a su fila) · Esc: cerrar" : "Enter: usar este · Tab: seguir sin Siigo · Esc: cerrar")
      : !copiaConsultada ? "La copia del catálogo de Siigo aún no está disponible en este equipo."
      : texto ? "Ningún producto de Siigo coincide con «" + texto + "»." : "El catálogo de Siigo está vacío.";
    lista.replaceChildren(ayuda);
    dibujados = 0;
    elegido = -1;
    dibujarHasta(TANDA);
    lista.hidden = !principal && !encontrados.length;
    lista.scrollTop = 0;
    campo.setAttribute("aria-expanded", String(!lista.hidden));
    elegir(encontrados.length ? 0 : -1);
  }

  function dibujarHasta(cantidad) {
    const hasta = Math.min(cantidad, encontrados.length);
    if (dibujados >= hasta) return;
    const tanda = document.createDocumentFragment();
    while (dibujados < hasta) { tanda.append(opcion(encontrados[dibujados], dibujados)); dibujados++; }
    lista.insertBefore(tanda, ayuda);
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
    } else if (elegido >= 0 && tecla === "Enter") {
      if (!abrir && !evento.repeat) usar(encontrados[elegido]); // el primer Enter en el buscador vacío solo abre la lista
    } else if (elegido >= 0 && !abrir) {
      const siguiente = elegido + (tecla === "ArrowDown" ? 1 : -1);
      const n = encontrados.length;
      elegir(principal ? Math.max(0, Math.min(siguiente, n - 1)) : (siguiente + n) % n, true);
    }
  }

  /** Llena la fila con el producto de Siigo; si ya está contado, lleva a esa fila. */
  function usar(producto) {
    const principal = campo === buscador;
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

  function enfocar() { buscador.focus(); buscador.select(); }

  App.sugerencias = { montar, cerrar, enfocar };
})(globalThis.App = globalThis.App || {});
