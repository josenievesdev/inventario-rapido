/*
 * La hoja de conteo de las pantallas táctiles: sube desde abajo con el producto completo y un teclado de números
 * propio, como el de una caja de supermercado, así el teclado del sistema no tapa la pantalla.
 * Se abre al tocar un producto en el buscador de arriba o en la lista. Guarda con las mismas reglas que la fila nueva.
 */
(function (App) {
  "use strict";

  const { buscar, crear } = App.dom;
  const { mostrar } = App.numeros;
  const emisor = App.crearEmisor(); // avisa al cerrarse la hoja
  const guardado = App.crearEmisor(); // avisa al guardar, con el producto como quedó (la cámara vuelve por el siguiente)
  const TEXTOS = ["nombre", "siigo", "sku", "precioVenta"]; // lo que no se marca con el teclado de números
  let hoja, titulo, nombre, claves, datos, nota, mas, campos, cajas, diferencia, error, borrarBoton;
  /**
   * id: el producto guardado que se corrige; null si es nuevo.
   * textos: nombre, código Siigo, SKU y precio de venta, como se escriben.
   * cuentas: lo marcado en Contado y en Compra (App.cuenta). objetivo: cuál de los dos marca el teclado.
   */
  let estado = null;

  function columna(clave) { return App.columnas.find((c) => c.clave === clave); }

  function montar() {
    hoja = buscar("#hoja-conteo");
    titulo = buscar("#hc-titulo");
    nombre = buscar("#hc-nombre");
    claves = buscar("#hc-claves");
    datos = buscar("#hc-datos");
    nota = buscar("#hc-nota");
    mas = buscar("#hc-mas");
    diferencia = buscar("#hc-diferencia");
    error = buscar("#hc-error");
    borrarBoton = buscar("#hc-borrar");
    campos = [...hoja.querySelectorAll(".hc-campos [data-clave]")];
    cajas = [...hoja.querySelectorAll("[data-objetivo]")];

    buscar("#hc-teclado").addEventListener("click", (evento) => {
      const boton = evento.target.closest("button");
      if (!boton || !estado) return;
      if (boton.id === "hc-guardar") guardar();
      else pulsar(boton.dataset.tecla);
    });
    cajas.forEach((caja) => caja.addEventListener("click", () => elegir(caja.dataset.objetivo)));
    campos.forEach((campo) => campo.addEventListener("input", () => {
      if (!estado) return;
      estado.textos[campo.dataset.clave] = campo.value;
      campo.classList.remove("con-error");
      limpiarError();
      pintar();
    }));
    buscar("#hc-cerrar").addEventListener("click", cerrar);
    borrarBoton.addEventListener("click", borrar);
    hoja.addEventListener("keydown", alPulsar);
    hoja.addEventListener("close", () => { estado = null; emisor.emitir(); });
    hoja.addEventListener("click", (evento) => { if (evento.target === hoja && App.dom.fuera(hoja, evento)) cerrar(); }); // toque en el fondo oscuro
    [App.copiaSiigo, App.sincronizador].forEach((fuente) => fuente.alCambiar(() => { if (estado) pintar(); }));
  }

  /* ---------- Abrir ---------- */

  /** Un producto del catálogo de Siigo. Si ya está contado, se corrige ese conteo en vez de repetirlo. */
  function abrirSiigo(producto) {
    const contado = producto.codigo && App.inventario.todos().find((p) => p.siigo === producto.codigo);
    if (contado) { abrirProducto(contado.id); return; }
    const referencia = producto.referencia || "";
    const sku = referencia && !App.inventario.buscarRepetido(columna("sku"), referencia) ? referencia : ""; // el SKU no se repite
    abrir(null, {
      nombre: (producto.nombre || "").slice(0, columna("nombre").maximo), siigo: producto.codigo, sku,
      precioVenta: producto.precios[0] ?? null, precioCompra: null, stock: null
    });
  }

  /** Un producto ya contado: se corrige. */
  function abrirProducto(id) {
    const producto = App.inventario.obtener(id);
    if (producto) abrir(id, producto);
  }

  /**
   * Un producto que no está en Siigo: se cuenta con el nombre que se escribió en el buscador.
   * sku: el código de barras que leyó la cámara; sin nombre, el cursor va a escribirlo.
   */
  function abrirNuevo(texto, { sku = "" } = {}) {
    const nombreNuevo = App.textos.limpiar(texto).slice(0, columna("nombre").maximo);
    abrir(null, { nombre: nombreNuevo, siigo: "", sku: sku.slice(0, columna("sku").maximo), precioVenta: null, precioCompra: null, stock: null });
    mas.open = true; // a la vista el nombre, por si hay que corregirlo
    if (!nombreNuevo) buscar("#hc-campo-nombre").focus();
  }

  function abrir(id, valores) {
    estado = {
      id,
      textos: Object.fromEntries(TEXTOS.map((clave) => [clave, App.productos.mostrarCasilla(columna(clave), valores[clave])])),
      cuentas: { stock: App.cuenta.empezar(valores.stock), precioCompra: App.cuenta.empezar(valores.precioCompra) },
      objetivo: "stock"
    };
    estado.alAbrir = foto();
    campos.forEach((campo) => {
      campo.value = estado.textos[campo.dataset.clave];
      campo.classList.remove("con-error");
    });
    mas.open = false;
    borrarBoton.hidden = !id;
    limpiarError();
    pintar();
    if (!hoja.open) hoja.showModal();
    hoja.scrollTop = 0;
    cajas[0].focus({ preventScroll: true }); // un botón: no abre el teclado del sistema
  }

  function cerrar() { if (hoja.open) hoja.close(); }
  function abierta() { return hoja.open; }

  /* ---------- Marcar ---------- */

  function pulsar(tecla) {
    const maximo = columna(estado.objetivo).maximo;
    estado.cuentas[estado.objetivo] = App.cuenta.pulsar(estado.cuentas[estado.objetivo], tecla, { enteros: String(Math.floor(maximo)).length });
    limpiarError();
    pintar();
  }

  function elegir(objetivo) {
    if (!estado) return;
    estado.objetivo = objetivo;
    pintar();
  }

  /** Con un teclado físico (tablet con teclado o lector de códigos): números, coma, +, borrar y Enter para guardar. */
  function alPulsar(evento) {
    if (!estado || evento.ctrlKey || evento.metaKey || evento.altKey) return;
    if (evento.target.matches("input")) {
      if (evento.key === "Enter") { evento.preventDefault(); evento.target.blur(); } // cierra el teclado del sistema
      return;
    }
    const tecla = { ".": ",", Backspace: "borrar", Delete: "limpiar" }[evento.key] || evento.key;
    if (/^\d$/.test(tecla) || [",", "+", "borrar", "limpiar"].includes(tecla)) {
      evento.preventDefault();
      pulsar(tecla);
    } else if (evento.key === "Enter") {
      evento.preventDefault();
      if (!evento.repeat) guardar();
    }
  }

  /* ---------- Lector de códigos con la hoja abierta (ver teclado.js) ---------- */

  function foto() { return JSON.stringify([estado.textos, estado.cuentas]); }

  /** Devuelve cómo dejar lo marcado igual que ahora, por si las teclas que siguen eran del lector. */
  function recordar() {
    const cuentas = { ...estado.cuentas };
    return () => {
      if (!estado) return;
      estado.cuentas = cuentas;
      pintar();
    };
  }

  /** Sin nada a medias se pasa al producto leído; con algo sin guardar, se avisa y no se toca. */
  function leido(codigo) {
    if (!estado) return;
    if (foto() !== estado.alAbrir) {
      error.textContent = "Leíste otro código: guarda o cierra este primero.";
      App.mensajes.pitido();
      if (navigator.vibrate) navigator.vibrate(90);
      return;
    }
    hoja.addEventListener("close", () => setTimeout(() => App.sugerencias.leer(codigo)), { once: true });
    cerrar();
  }

  /* ---------- Dibujo ---------- */

  function pintar() {
    if (!estado) return;
    const copia = App.frente.catalogo();
    const siigo = App.catalogo.porCodigo(copia, estado.textos.siigo);
    const guardado = estado.id ? App.inventario.obtener(estado.id) : null;
    const textoNombre = App.textos.limpiar(estado.textos.nombre);
    titulo.textContent = guardado ? "Ya contado · " + guardado.codigo : estado.textos.siigo ? "Contar" : "Producto nuevo, sin Siigo";
    nombre.textContent = textoNombre || (siigo && siigo.nombre) || "Escribe el nombre del producto";
    nombre.classList.toggle("sin-nombre", !textoNombre && !siigo);
    pintarClaves(siigo);
    pintarDatos(copia, siigo);
    pintarCajas();
    pintarDiferencia();
  }

  function pintarClaves(siigo) {
    const lista = [];
    const codigo = estado.textos.siigo.trim();
    if (codigo) lista.push(["Código Siigo", codigo]);
    const referencia = (siigo && siigo.referencia) || estado.textos.sku.trim();
    if (referencia) lista.push([siigo && siigo.referencia ? "Ref." : "SKU", referencia]);
    if (siigo && siigo.barras) lista.push(["Barras", siigo.barras]);
    if (siigo && siigo.unidad && !/^unidad(es)?$/i.test(siigo.unidad.trim())) lista.push(["Se mide en", siigo.unidad]);
    claves.replaceChildren(...lista.map(([rotulo, valor]) => crear("span", {}, rotulo + " ", crear("b", { texto: valor }))));
    claves.hidden = !lista.length;
  }

  /** En Siigo, cada bodega y los precios de venta con ganancia (calculados desde la compra o, sin ella, los de Siigo). */
  function pintarDatos(copia, siigo) {
    const piezas = [];
    if (siigo) {
      piezas.push({ titulo: "En Siigo", valor: cantidad(siigo.disponible), clase: "total" });
      copia.bodegas.forEach((bodega, k) => piezas.push({ titulo: bodega.nombre, valor: cantidad(siigo.bodegas[k]) }));
    }
    const compra = App.cuenta.total(estado.cuentas.precioCompra);
    App.precios.deVenta(compra, siigo ? siigo.precios : [], copia ? copia.listas : []).forEach((f) => {
      if (f.calculado === null && f.siigo === null) return;
      const titulo = "Precio " + f.porcentaje + " %";
      if (f.calculado === null) piezas.push({ titulo, valor: dinero(f.siigo), sub: "de Siigo" });
      else if (f.siigo === null) piezas.push({ titulo, valor: dinero(f.calculado), sub: "con la compra" });
      else piezas.push({ titulo, valor: dinero(f.calculado), sub: "Siigo " + dinero(f.siigo) + (f.cuadra ? "" : " ≠"), clase: f.cuadra ? "" : "aviso" });
    });
    datos.replaceChildren(...piezas.map((p) => crear("div", { clase: p.clase || null },
      crear("dt", { texto: p.titulo }),
      crear("dd", {}, p.valor, ...(p.sub ? [crear("small", { texto: p.sub })] : [])))));
    datos.hidden = !piezas.length;
    const aviso = notaDe(copia, siigo);
    nota.textContent = aviso;
    nota.hidden = !aviso;
  }

  function notaDe(copia, siigo) {
    const codigo = estado.textos.siigo.trim();
    if (!codigo) return "Sin código Siigo: no hay con qué comparar. Si lo tiene, escríbelo en «Más datos».";
    if (!copia) return "Aún no hay copia del catálogo de Siigo en este equipo.";
    if (!siigo) return "El código " + codigo + " no está en la copia de Siigo.";
    return "";
  }

  function pintarCajas() {
    cajas.forEach((caja) => {
      const objetivo = caja.dataset.objetivo;
      const cuenta = estado.cuentas[objetivo];
      const total = App.cuenta.total(cuenta);
      const signo = objetivo === "precioCompra" ? "$" : "";
      const sumando = App.cuenta.sumando(cuenta);
      caja.setAttribute("aria-pressed", String(objetivo === estado.objetivo));
      caja.toggleAttribute("data-intacto", cuenta.intacto);
      caja.toggleAttribute("data-vacia", total === null && !sumando);
      const texto = total === null && !sumando ? "—" : (sumando ? "" : signo) + App.cuenta.mostrar(cuenta);
      buscar(".hc-valor", caja).textContent = texto;
      caja.toggleAttribute("data-largo", texto.length > 11); // varios montones: letra más pequeña
      buscar(".hc-suma", caja).textContent = sumando ? "= " + signo + (total === null ? "0" : mostrar(total)) : "";
    });
  }

  /** Contado − En Siigo, en palabras, mientras se marca. */
  function pintarDiferencia() {
    const r = App.frente.comparar(estado.textos.siigo.trim(), App.cuenta.total(estado.cuentas.stock));
    const conSiigo = r.siigo !== null && r.siigo !== undefined;
    diferencia.replaceChildren(...(conSiigo ? [
      crear("span", { texto: "Siigo dice " + mostrar(r.siigo) }),
      crear("span", { clase: "dif", "data-tipo": r.dicho.tipo, texto: r.dicho.tipo === "nada" ? "Marca lo contado" : r.dicho.texto })
    ] : []));
    diferencia.hidden = !conSiigo;
  }

  function cantidad(numero) { return numero === null || numero === undefined ? "—" : mostrar(numero); }
  function dinero(numero) { return numero === null || numero === undefined ? "—" : "$" + mostrar(numero); }

  /* ---------- Guardar ---------- */

  /** Todo como texto, igual que en la fila nueva: así se revisa con las mismas reglas. */
  function textosDeFila() {
    const numero = (objetivo) => {
      const total = App.cuenta.total(estado.cuentas[objetivo]);
      return total === null ? "" : mostrar(total);
    };
    return { ...estado.textos, stock: numero("stock"), precioCompra: numero("precioCompra") };
  }

  function guardar() {
    if (!estado) return;
    const textos = textosDeFila();
    try {
      if (estado.id) guardarCambios(textos);
      else guardarNuevo(textos);
    } catch (fallo) {
      console.error(fallo);
      fallar(null, "Sin espacio en el navegador: no se guardó");
    }
  }

  function guardarNuevo(textos) {
    const { valores, errores } = App.productos.revisarFila(textos, App.inventario.buscarRepetido);
    if (errores.length) { fallar(errores[0].clave, errores[0].error); return; }
    const producto = App.inventario.agregar(valores);
    App.filtros.limpiar();
    terminar(producto.id, "Contado " + producto.codigo + ": " + mostrar(producto.stock));
  }

  function guardarCambios(textos) {
    const id = estado.id;
    const actual = App.inventario.obtener(id);
    if (!actual) { cerrar(); App.mensajes.nota("Ese producto ya no está en el conteo"); return; }
    const cambios = [];
    for (const col of App.columnas) {
      const revision = App.productos.revisarCasilla(col, textos[col.clave], {
        exigir: true, buscarRepetido: (c, valor) => App.inventario.buscarRepetido(c, valor, id)
      });
      if (revision.error) { fallar(col.clave, revision.error); return; }
      if (revision.valor !== actual[col.clave]) cambios.push([col.clave, revision.valor]);
    }
    if (!cambios.length) { cerrar(); App.mensajes.nota("Sin cambios", 2000); return; }
    cambios.forEach(([clave, valor]) => App.inventario.cambiar(id, clave, valor));
    terminar(id, "Corregido " + actual.codigo + ": " + mostrar(App.inventario.obtener(id).stock));
  }

  function terminar(id, aviso) {
    cerrar();
    App.tabla.resaltar(id);
    App.tabla.pintar();
    App.tabla.revelar(id);
    App.mensajes.bien(aviso);
    guardado.emitir(App.inventario.obtener(id));
  }

  /** Muestra qué falta y lleva la vista a ese dato. */
  function fallar(clave, texto) {
    if (clave === "stock" && texto === columna("stock").falta) texto = "Marca lo contado con los números";
    error.textContent = texto;
    if (clave === "stock" || clave === "precioCompra") elegir(clave);
    const campo = campos.find((c) => c.dataset.clave === clave);
    if (campo) {
      mas.open = true;
      campo.classList.add("con-error");
      campo.scrollIntoView({ block: "nearest" });
    }
    if (navigator.vibrate) navigator.vibrate(90);
  }

  function limpiarError() { error.textContent = ""; }

  /* ---------- Borrar ---------- */

  function borrar() {
    const id = estado && estado.id;
    if (!id) return;
    cerrar();
    App.tabla.borrar(id); // pide confirmar
  }

  App.hojaConteo = { montar, abrirSiigo, abrirProducto, abrirNuevo, abierta, cerrar, recordar, leido, alCerrar: emisor.escuchar, alGuardar: guardado.escuchar };
})(globalThis.App = globalThis.App || {});
