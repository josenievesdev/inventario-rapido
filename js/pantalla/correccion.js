/*
 * Corregir productos de Siigo: nombre, referencia de fábrica, marca y código de barras. Propone lo que encontró «Revisar datos»
 * (nombres en minúsculas, la marca puesta en la referencia) y deja corregir cualquier producto buscándolo.
 * Lo corregido se guarda en este equipo y pasa a Siigo con su plantilla de Excel («Pasar a Siigo», pantalla/plantilla.js).
 * Desde aquí nunca se escribe en Siigo.
 */
(function (App) {
  "use strict";

  const { buscar, crear } = App.dom;
  const { mostrar } = App.numeros;
  const TANDA = 20;         // tarjetas por tanda: cientos de casillas de una vez trabarían la pantalla
  const BUSCADOS = 30;      // productos que trae una búsqueda
  const ENTRE_TECLAS = 60;  // ms: un lector de barras escribe más rápido que una persona (como en teclado.js)
  const CONFIRMAR = 5000;   // ms para el segundo toque de «Guardar todos»
  const LISTAS = [
    { clave: "nombres", titulo: "Nombres", todos: "solo el nombre", vacia: "No hay nombres por arreglar." },
    { clave: "referencias", titulo: "Marca en la referencia", todos: "solo la referencia y la marca", vacia: "No hay referencias con la marca por arreglar." },
    { clave: "guardados", titulo: "Guardados", vacia: "Aún no hay correcciones guardadas." }
  ];
  const PISTAS = { referencia: "El código de fábrica (SKU)", marca: "Marca del producto", barras: "Escanéalo o escríbelo" };

  let ventana, resumen, chips, campoBuscar, lista, botonSiigo, botonLista;
  let filtro = "nombres";
  let items = [];             // lo que se ve: [{ producto, cambios, modo, guardado, iniciales }]
  let porCodigo = new Map();  // código → item
  let dibujadas = 0;
  let repasada = null;        // la copia de Siigo con que se repasaron las guardadas
  let reloj = 0;
  let rafaga = null;          // lo que va escribiendo un lector de barras: { texto, ultima, entrada, antes }
  let numero = 0;             // para los id de las casillas
  let confirmando = null;     // { grupo, hasta }: «Guardar todos» espera el segundo toque

  function montar() {
    ventana = buscar("#dialogo-correccion");
    resumen = buscar("#correccion-resumen");
    chips = buscar("#correccion-listas");
    campoBuscar = buscar("#correccion-buscar");
    lista = buscar("#correccion-tarjetas");
    botonSiigo = buscar("#correccion-siigo");
    botonLista = buscar("#correccion-csv");
    buscar("#correccion-cerrar").addEventListener("click", () => ventana.close());
    ventana.addEventListener("click", (evento) => { if (evento.target === ventana && App.dom.fuera(ventana, evento)) ventana.close(); });
    ventana.addEventListener("close", () => { if (App.vistas.esSiigo() && !App.tactil.activo() && !document.querySelector("dialog[open]")) App.vistaSiigo.enfocar(); });
    chips.addEventListener("click", (evento) => {
      const chip = evento.target.closest("[data-lista]");
      if (!chip) return;
      filtro = chip.dataset.lista;
      campoBuscar.value = "";
      pintar();
    });
    campoBuscar.addEventListener("input", () => { clearTimeout(reloj); reloj = setTimeout(pintar, 150); });
    campoBuscar.addEventListener("keydown", alBuscar);
    lista.addEventListener("click", alTocar);
    lista.addEventListener("input", (evento) => {
      const tarjeta = evento.target.closest(".corr-tarjeta");
      if (tarjeta) marcar(tarjeta);
    });
    lista.addEventListener("keydown", alPulsar);
    lista.addEventListener("scroll", () => { if (lista.scrollTop + lista.clientHeight > lista.scrollHeight - 400) dibujarMas(); }, { passive: true });
    botonSiigo.addEventListener("click", () => {
      if (botonSiigo.getAttribute("aria-disabled") === "true") { App.mensajes.nota("Primero guarda alguna corrección"); return; }
      App.vistaPlantilla.abrir();
    });
    botonLista.addEventListener("click", bajarLista);
    App.copiaSiigo.alCambiar(repasar);
    App.cambiosSiigo.alCambiar(() => { if (ventana.open) pintarCifras(); });
  }

  /** producto: abre directo en ese producto (desde su ficha en la vista de Siigo). */
  function abrir({ producto = null } = {}) {
    const copia = App.frente.catalogo();
    if (!copia) {
      App.mensajes.nota("Aún no hay copia de Siigo en este equipo: pulsa «Actualizar desde Siigo»");
      return;
    }
    repasar();
    campoBuscar.value = producto ? producto.codigo : "";
    if (!producto) filtro = primeraConAlgo(copia);
    pintar();
    if (!ventana.open) ventana.showModal();
    const primero = producto && !App.tactil.activo() ? buscar(".corr-tarjeta input", lista) : null;
    if (primero) { primero.focus(); primero.select(); } else buscar("#correccion-titulo").focus();
  }

  function primeraConAlgo(copia) {
    return ["nombres", "referencias"].find((grupo) => fichas(copia, grupo).length) || "guardados";
  }

  /* ---------- Qué se muestra ---------- */

  /** Lo que propone «Revisar datos» para esa lista, sin lo que ya se decidió. */
  function fichas(copia, grupo) {
    return App.revision.de(copia).productos.filter((ficha) =>
      App.correcciones.porRevisar(grupo, ficha.cambios, App.cambiosSiigo.de(ficha.producto.codigo), ficha.producto));
  }

  const propuestas = new WeakMap(); // copia → Map(producto → cambios)
  function propuestaDe(copia, producto) {
    if (!propuestas.has(copia)) propuestas.set(copia, new Map(App.revision.de(copia).productos.map((f) => [f.producto, f.cambios])));
    return propuestas.get(copia).get(producto) || {};
  }

  function guardadas() { return App.cambiosSiigo.todas().filter(App.correcciones.tieneCambios); }

  /**
   * Un producto como se ve en su tarjeta. iniciales: lo corregido y guardado; si no, lo propuesto (salvo en «Guardados»);
   * si no, lo que dice Siigo.
   */
  function item(producto, cambios, modo) {
    const guardado = App.cambiosSiigo.de(producto.codigo);
    const iniciales = {};
    App.correcciones.CAMPOS.forEach(({ clave }) => {
      if (guardado && Object.hasOwn(guardado.valores, clave)) iniciales[clave] = guardado.valores[clave];
      else if (modo !== "guardados" && Object.hasOwn(cambios, clave)) iniciales[clave] = cambios[clave];
      else iniciales[clave] = String(producto[clave] ?? "");
    });
    return { producto, cambios, modo, guardado, iniciales };
  }

  /** Una corrección de un producto que ya no está en la copia de Siigo: se ve con lo que se guardó de él. */
  function ausente(guardado) {
    const producto = { codigo: guardado.codigo, ...guardado.antes, falta: true };
    return { ...item(producto, {}, "guardados"), guardado };
  }

  function itemsDe(copia, texto) {
    if (texto) {
      const exacto = App.catalogo.porCodigo(copia, texto);
      const otros = App.catalogo.buscar(copia, texto, BUSCADOS).productos.filter((p) => p !== exacto);
      return [...(exacto ? [exacto] : []), ...otros].slice(0, BUSCADOS).map((p) => item(p, propuestaDe(copia, p), "buscar"));
    }
    if (filtro === "guardados") {
      return guardadas().map((g) => {
        const producto = App.catalogo.porCodigo(copia, g.codigo);
        return producto ? item(producto, {}, "guardados") : ausente(g);
      });
    }
    return fichas(copia, filtro).map((ficha) => item(ficha.producto, ficha.cambios, "lista"));
  }

  function pintar() {
    const copia = App.frente.catalogo();
    if (!copia) return;
    const texto = campoBuscar.value.trim();
    items = itemsDe(copia, texto);
    porCodigo = new Map(items.map((it) => [it.producto.codigo, it]));
    confirmando = null;
    pintarCifras(copia);
    lista.replaceChildren(...cabecera(texto));
    dibujadas = 0;
    dibujarMas();
    lista.scrollTop = 0;
  }

  /** Arriba de las tarjetas: guardar toda la lista de una vez, o por qué está vacía. */
  function cabecera(texto) {
    if (!items.length) {
      const vacia = texto ? "Ningún producto coincide con «" + texto + "»." : LISTAS.find((l) => l.clave === filtro).vacia;
      return [crear("p", { clase: "corr-vacia", texto: vacia })];
    }
    if (texto || filtro === "guardados") return [];
    const datos = LISTAS.find((l) => l.clave === filtro);
    const cuantos = mostrar(items.length);
    return [crear("div", { clase: "corr-todos" },
      crear("p", { texto: (items.length === 1 ? "1 producto" : cuantos + " productos") + " por revisar. Corrige los que haga falta y guarda uno por uno, o todos tal como se proponen (" + datos.todos + ")." }),
      crear("button", { clase: "boton", type: "button", "data-hace": "todos" }, App.dom.icono("listo"), crear("span", { texto: "Guardar los " + cuantos })))];
  }

  function dibujarMas() {
    const mas = buscar(".corr-mas", lista);
    if (mas) mas.remove();
    if (dibujadas >= items.length) return;
    const tanda = items.slice(dibujadas, dibujadas + TANDA).map(tarjeta);
    lista.append(...tanda);
    tanda.forEach(marcar);
    dibujadas += tanda.length;
    if (dibujadas < items.length) {
      lista.append(crear("button", { clase: "boton corr-mas", type: "button", "data-hace": "mas", texto: "Mostrar más (" + mostrar(items.length - dibujadas) + ")" }));
    }
  }

  function pintarCifras(copia = App.frente.catalogo()) {
    if (!copia) return;
    const texto = campoBuscar.value.trim();
    const cuentas = { nombres: fichas(copia, "nombres").length, referencias: fichas(copia, "referencias").length, guardados: guardadas().length };
    chips.replaceChildren(...LISTAS.map((l) => crear("button", { type: "button", "data-lista": l.clave, "aria-pressed": String(!texto && filtro === l.clave) },
      crear("span", { texto: l.titulo }), crear("b", { texto: mostrar(cuentas[l.clave]) }))));
    const n = cuentas.guardados;
    resumen.textContent = n
      ? (n === 1 ? "1 producto corregido" : mostrar(n) + " productos corregidos") + " en este equipo, por pasar a Siigo."
      : "Lo que corrijas se guarda en este equipo y pasa a Siigo con su plantilla de Excel.";
    botonSiigo.setAttribute("aria-disabled", String(!n));
    botonLista.hidden = !n;
  }

  /* ---------- La tarjeta de un producto ---------- */

  function tarjeta(it) {
    const { producto, guardado } = it;
    const conCambios = App.correcciones.tieneCambios(guardado);
    const botones = [];
    if (it.modo === "lista") botones.push(boton("dejar", "Dejar como está", "texto"));
    else if (conCambios) botones.push(boton("quitar", "Quitar el cambio", "texto"));
    if (!producto.falta) botones.push(boton("guardar", "Guardar", "principal", "listo"));
    const nota = notaDe(it);
    return crear("article", { clase: "corr-tarjeta", "data-codigo": producto.codigo, "data-guardada": conCambios },
      crear("header", { clase: "corr-cabeza" },
        crear("h3", { texto: producto.nombre || "(sin nombre)" }),
        crear("p", { clase: "corr-claves", texto: ["Código " + producto.codigo, producto.grupo, producto.activo === "No" ? "Inactivo" : ""].filter(Boolean).join(" · ") })),
      ...(nota ? [crear("p", { clase: "corr-nota", "data-tipo": nota.tipo, texto: nota.texto })] : []),
      crear("div", { clase: "corr-campos" }, ...App.correcciones.CAMPOS.map((campo) => casilla(campo, it))),
      crear("p", { clase: "corr-error", role: "alert" }),
      crear("footer", { clase: "corr-pie" }, ...botones));
  }

  function notaDe({ producto, guardado, cambios }) {
    if (producto.falta) return { tipo: "mal", texto: "Este producto ya no está en la copia de Siigo: puede que lo hayan borrado o le cambiaran el código." };
    const como = guardado ? App.correcciones.estado(guardado, producto) : null;
    if (como && como.cambiados.length) {
      const datos = como.cambiados.map((clave) => App.correcciones.campo(clave).titulo.toLowerCase()).join(" y ");
      return { tipo: "mal", texto: "En Siigo cambiaron " + datos + " después de tu corrección: revisa y guarda otra vez, o quítala." };
    }
    if (App.correcciones.tieneCambios(guardado)) return { tipo: "bien", texto: "Guardado en este equipo. Falta pasarlo a Siigo." };
    if (Object.hasOwn(cambios, "referencia") && !cambios.referencia) {
      return { tipo: "ojo", texto: "La referencia es para el código de fábrica (SKU): si lo tienes a mano, escríbelo; la marca va en su casilla." };
    }
    return null;
  }

  function boton(hace, texto, clase, icono) {
    return crear("button", { clase: "boton " + clase, type: "button", "data-hace": hace }, ...(icono ? [App.dom.icono(icono)] : []), crear("span", { texto }));
  }

  function casilla(campo, it) {
    const id = "corr-" + (++numero);
    const entrada = crear("input", {
      id, clase: "campo", type: "text", autocomplete: "off", spellcheck: "false", enterkeyhint: "done", "data-clave": campo.clave,
      placeholder: PISTAS[campo.clave] || null, disabled: it.producto.falta || null
    });
    entrada.value = it.iniciales[campo.clave];
    const conCamara = campo.clave === "barras" && !it.producto.falta && App.camara.disponible();
    const caja = conCamara
      ? crear("div", { clase: "corr-con-boton" }, entrada,
        crear("button", { clase: "corr-camara", type: "button", "data-hace": "camara", "aria-label": "Escanear el código de barras con la cámara" }, App.dom.icono("escanear")))
      : entrada;
    return crear("div", { clase: "corr-campo", "data-clave": campo.clave },
      crear("label", { for: id, texto: campo.titulo }), caja, crear("small", { clase: "corr-antes" }));
  }

  /** Lo que cambia frente a Siigo se resalta, con lo que dice Siigo debajo. */
  function marcar(tarjeta) {
    const it = porCodigo.get(tarjeta.dataset.codigo);
    if (!it) return;
    tarjeta.querySelectorAll(".corr-campo").forEach((caja) => {
      const clave = caja.dataset.clave;
      const entrada = buscar("input", caja);
      const actual = String(it.producto[clave] ?? "");
      const cambia = App.correcciones.limpiar(clave, entrada.value) !== actual;
      caja.toggleAttribute("data-cambia", cambia);
      buscar(".corr-antes", caja).textContent = cambia ? "En Siigo: " + (actual || "(vacío)") : "";
      entrada.removeAttribute("aria-invalid");
    });
    buscar(".corr-error", tarjeta).textContent = "";
  }

  function avisar(tarjeta, texto, clave) {
    buscar(".corr-error", tarjeta).textContent = texto;
    const entrada = clave ? buscar('input[data-clave="' + clave + '"]', tarjeta) : null;
    if (entrada) {
      entrada.setAttribute("aria-invalid", "true");
      if (!App.tactil.activo()) entrada.focus();
    }
  }

  /* ---------- Guardar, dejar como está, quitar ---------- */

  const ahora = () => new Date().toISOString();

  /** Guarda en este equipo; si el navegador no tiene espacio, lo dice y devuelve false. */
  function escribir(hacer, tarjeta = null) {
    try {
      hacer();
      return true;
    } catch (error) {
      console.error("Correcciones:", error);
      const texto = "No se pudo guardar en este equipo" + (error && error.name === "QuotaExceededError" ? ": no le queda espacio." : ".");
      if (tarjeta) avisar(tarjeta, texto);
      else App.mensajes.nota(texto, 8000);
      return false;
    }
  }

  function leer(tarjeta) {
    return Object.fromEntries(App.correcciones.CAMPOS.map(({ clave }) =>
      [clave, App.correcciones.limpiar(clave, buscar('input[data-clave="' + clave + '"]', tarjeta).value)]));
  }

  function guardar(tarjeta) {
    const it = porCodigo.get(tarjeta.dataset.codigo);
    if (!it || it.producto.falta) return;
    const valores = leer(tarjeta);
    for (const { clave } of App.correcciones.CAMPOS) {
      const error = App.correcciones.validar(clave, valores[clave]);
      if (error) { avisar(tarjeta, error, clave); return; }
    }
    const choque = valores.barras !== String(it.producto.barras ?? "") ? choqueDeBarras(it.producto, valores.barras) : "";
    if (choque) { avisar(tarjeta, choque, "barras"); return; }
    const anterior = App.cambiosSiigo.de(it.producto.codigo);
    const nueva = App.correcciones.registro(it.producto, valores, ahora(), anterior);
    if (!escribir(() => (nueva ? App.cambiosSiigo.guardar(nueva) : App.cambiosSiigo.quitar(it.producto.codigo)), tarjeta)) return;
    App.mensajes.bien(App.correcciones.tieneCambios(nueva) ? "Guardado en este equipo" : "Sin cambios: queda como está en Siigo");
    terminar(tarjeta);
  }

  /** ¿Otro producto ya tiene ese código de barras (en Siigo o en lo corregido)? */
  function choqueDeBarras(producto, barras) {
    const clave = App.catalogo.clave(barras);
    if (!clave) return "";
    const copia = App.frente.catalogo();
    const barrasDe = (p) => {
      const g = App.cambiosSiigo.de(p.codigo);
      return g && Object.hasOwn(g.valores, "barras") ? g.valores.barras : p.barras;
    };
    const otro = copia.productos.find((p) => p.codigo !== producto.codigo && App.catalogo.clave(barrasDe(p)) === clave);
    return otro ? "Ese código de barras ya es de «" + (otro.nombre || otro.codigo) + "» (código " + otro.codigo + ")." : "";
  }

  function dejar(tarjeta) {
    const it = porCodigo.get(tarjeta.dataset.codigo);
    if (!it || it.modo !== "lista") return;
    const nueva = App.correcciones.saltar(it.producto, filtro, ahora(), App.cambiosSiigo.de(it.producto.codigo));
    if (!escribir(() => App.cambiosSiigo.guardar(nueva), tarjeta)) return;
    terminar(tarjeta);
  }

  function quitar(tarjeta) {
    const it = porCodigo.get(tarjeta.dataset.codigo);
    const guardado = it && App.cambiosSiigo.de(it.producto.codigo);
    if (!guardado) return;
    const quedan = (guardado.saltados || []).length ? { ...guardado, valores: {} } : null;
    if (!escribir(() => (quedan ? App.cambiosSiigo.guardar(quedan) : App.cambiosSiigo.quitar(guardado.codigo)), tarjeta)) return;
    App.mensajes.bien("Corrección quitada: queda como está en Siigo");
    terminar(tarjeta);
  }

  /** Después de guardar: si el producto ya no va en esta lista, sale; si sigue, se repinta. El cursor pasa al siguiente. */
  function terminar(tarjeta) {
    const viejo = porCodigo.get(tarjeta.dataset.codigo);
    const copia = App.frente.catalogo();
    const producto = viejo.producto.falta ? null : viejo.producto;
    let nuevo = null;
    if (producto && viejo.modo === "lista") {
      if (App.correcciones.porRevisar(filtro, viejo.cambios, App.cambiosSiigo.de(producto.codigo), producto)) nuevo = item(producto, viejo.cambios, "lista");
    } else if (producto && viejo.modo === "guardados") {
      if (App.correcciones.tieneCambios(App.cambiosSiigo.de(producto.codigo))) nuevo = item(producto, {}, "guardados");
    } else if (producto) {
      nuevo = item(producto, propuestaDe(copia, producto), "buscar");
    }
    const siguiente = tarjeta.nextElementSibling;
    const indice = items.indexOf(viejo);
    if (nuevo) {
      items[indice] = nuevo;
      porCodigo.set(producto.codigo, nuevo);
      const otra = crearTarjeta(nuevo);
      tarjeta.replaceWith(otra);
    } else {
      items.splice(indice, 1);
      porCodigo.delete(viejo.producto.codigo);
      dibujadas--;
      tarjeta.remove();
      if (!items.length) lista.replaceChildren(...cabecera(campoBuscar.value.trim()));
      else if (dibujadas < Math.min(items.length, TANDA)) dibujarMas();
      actualizarCabecera();
    }
    if (!App.tactil.activo() && siguiente && siguiente.classList.contains("corr-tarjeta")) {
      const primero = buscar("input", siguiente);
      if (primero) { primero.focus(); primero.select(); }
    }
  }

  function crearTarjeta(it) {
    const nodo = tarjeta(it);
    marcar(nodo);
    return nodo;
  }

  /** ¿Alguien cambió algo en esta tarjeta desde que se pintó? */
  function editada(tarjeta) {
    const it = porCodigo.get(tarjeta.dataset.codigo);
    return Boolean(it) && App.correcciones.CAMPOS.some(({ clave }) => {
      const entrada = buscar('input[data-clave="' + clave + '"]', tarjeta);
      return entrada && entrada.value !== it.iniciales[clave];
    });
  }

  /** El aviso de «Guardar los N» con la cuenta al día. */
  function actualizarCabecera() {
    const caja = buscar(".corr-todos", lista);
    if (!caja || !items.length) return;
    caja.replaceWith(...cabecera(""));
  }

  /** Toda la lista tal como se propone, solo los datos de esa lista. Pide un segundo toque. */
  function guardarTodos(boton) {
    const grupo = filtro;
    // «Guardar los N» guarda lo propuesto: lo que alguien escribió en una tarjeta sin guardarla se perdería.
    const tocada = [...lista.querySelectorAll(".corr-tarjeta")].find(editada);
    if (tocada) {
      confirmando = null;
      avisar(tocada, "Esta tarjeta tiene cambios tuyos sin guardar: pulsa «Guardar» en ella antes de guardar todos.");
      tocada.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    if (!confirmando || confirmando.grupo !== grupo || Date.now() > confirmando.hasta) {
      confirmando = { grupo, hasta: Date.now() + CONFIRMAR };
      buscar("span", boton).textContent = "Toca otra vez para guardar los " + mostrar(items.length);
      boton.classList.add("principal");
      setTimeout(() => {
        if (!boton.isConnected || !confirmando || Date.now() < confirmando.hasta) return;
        confirmando = null;
        boton.classList.remove("principal");
        buscar("span", boton).textContent = "Guardar los " + mostrar(items.length);
      }, CONFIRMAR + 50);
      return;
    }
    confirmando = null;
    const datos = App.correcciones.GRUPOS[grupo];
    const cuando = ahora();
    const nuevas = items.map(({ producto, cambios }) => {
      const anterior = App.cambiosSiigo.de(producto.codigo);
      const valores = { ...(anterior ? anterior.valores : {}) };
      datos.forEach((clave) => { if (Object.hasOwn(cambios, clave)) valores[clave] = cambios[clave]; });
      const nueva = App.correcciones.registro(producto, valores, cuando, anterior);
      if (nueva && anterior) {
        Object.keys(nueva.antes).forEach((clave) => {
          if (!datos.includes(clave) && Object.hasOwn(anterior.antes || {}, clave)) nueva.antes[clave] = anterior.antes[clave];
        });
      }
      return nueva;
    }).filter(Boolean);
    const bien = escribir(() => App.cambiosSiigo.guardar(nuevas));
    pintar(); // si se llenó el espacio a mitad, lo que alcanzó a guardarse ya sale de la lista
    if (!bien) return;
    App.mensajes.bien((nuevas.length === 1 ? "1 producto guardado" : mostrar(nuevas.length) + " productos guardados") + " en este equipo", 4000);
  }

  /* ---------- Teclado, lector de barras y cámara ---------- */

  function alTocar(evento) {
    const elegido = evento.target.closest("button[data-hace]");
    if (!elegido) return;
    const hace = elegido.dataset.hace;
    if (hace === "todos") { guardarTodos(elegido); return; }
    if (hace === "mas") { dibujarMas(); return; }
    const tarjeta = elegido.closest(".corr-tarjeta");
    if (!tarjeta) return;
    if (hace === "guardar") guardar(tarjeta);
    else if (hace === "dejar") dejar(tarjeta);
    else if (hace === "quitar") quitar(tarjeta);
    else if (hace === "camara") escanear(tarjeta);
  }

  /**
   * Enter guarda la tarjeta. Un lector de barras escribe rapidísimo y termina con Enter: lo que lea va a la casilla del
   * código de barras (aunque el cursor estuviera en el nombre) y no guarda nada solo.
   */
  function alPulsar(evento) {
    const entrada = evento.target;
    if (!(entrada instanceof HTMLInputElement) || evento.isComposing) return;
    const tarjeta = entrada.closest(".corr-tarjeta");
    if (!tarjeta) return;
    const seguida = rafaga && rafaga.entrada === entrada && evento.timeStamp - rafaga.ultima <= ENTRE_TECLAS;
    if (evento.key.length === 1 && !evento.ctrlKey && !evento.metaKey && !evento.altKey) {
      if (!seguida) rafaga = { texto: "", entrada, antes: entrada.value };
      rafaga.texto += evento.key;
      rafaga.ultima = evento.timeStamp;
      return;
    }
    if (evento.key === "Enter") {
      evento.preventDefault();
      const leida = seguida && rafaga.texto.length >= 4 ? rafaga : null;
      rafaga = null;
      if (leida) leido(tarjeta, leida);
      else if (!evento.repeat) guardar(tarjeta);
      return;
    }
    if (evento.key !== "Shift") rafaga = null;
  }

  function leido(tarjeta, { texto, entrada, antes }) {
    const barras = buscar('input[data-clave="barras"]', tarjeta);
    if (entrada !== barras) entrada.value = antes; // lo que el lector escribió en otra casilla se deshace
    barras.value = App.correcciones.limpiar("barras", texto);
    marcar(tarjeta);
    App.mensajes.bip();
    if (entrada !== barras) App.mensajes.bien("Código de barras leído: quedó en su casilla");
    if (!App.tactil.activo()) barras.focus();
  }

  /** La cámara lee el código de barras y lo deja en su casilla, sin guardar: se revisa y se guarda con «Guardar». */
  function escanear(tarjeta) {
    const it = porCodigo.get(tarjeta.dataset.codigo);
    const barras = buscar('input[data-clave="barras"]', tarjeta);
    App.camara.abrir({
      para: it ? it.producto.nombre : "",
      capturar: (texto) => {
        barras.value = App.correcciones.limpiar("barras", texto);
        marcar(tarjeta);
        tarjeta.scrollIntoView({ block: "nearest" });
      },
      escribir: () => barras.focus()
    });
  }

  function alBuscar(evento) {
    if (evento.key === "Escape" && campoBuscar.value) {
      evento.preventDefault();
      campoBuscar.value = "";
      pintar();
    } else if (evento.key === "Enter" || evento.key === "ArrowDown") {
      evento.preventDefault();
      clearTimeout(reloj);
      pintar();
      const primero = buscar(".corr-tarjeta input", lista);
      if (primero) { primero.focus(); primero.select(); }
    }
  }

  /* ---------- Con una copia nueva de Siigo ---------- */

  /** Lo que Siigo ya tiene sale de las guardadas, y los «Dejar como está» de datos que cambiaron allá se vencen. */
  function repasar() {
    const copia = App.frente.catalogo();
    if (!copia || copia === repasada) return;
    repasada = copia;
    const { cambios, hechos } = App.correcciones.repasar(copia, App.cambiosSiigo.todas());
    if (!cambios.length) return;
    escribir(() => {
      App.cambiosSiigo.quitar(cambios.filter(([, nueva]) => !nueva).map(([vieja]) => vieja.codigo));
      App.cambiosSiigo.guardar(cambios.filter(([, nueva]) => nueva).map(([, nueva]) => nueva));
    });
    if (hechos) App.mensajes.bien(hechos === 1 ? "1 producto corregido ya está así en Siigo" : mostrar(hechos) + " productos corregidos ya están así en Siigo", 6000);
    if (ventana.open) pintar();
  }

  /* ---------- La lista de cambios ---------- */

  function bajarLista() {
    const copia = App.frente.catalogo();
    const filas = [];
    guardadas().forEach((guardado) => {
      const producto = App.catalogo.porCodigo(copia, guardado.codigo);
      const como = App.correcciones.estado(guardado, producto);
      Object.entries(guardado.valores).forEach(([clave, nuevo]) => {
        const estado = !producto ? "El producto ya no está en la copia de Siigo" : como.cambiados.includes(clave) ? "Cambió en Siigo después: revisar"
          : como.hechos.includes(clave) ? "Ya está en Siigo" : "Por pasar a Siigo";
        filas.push({ codigo: guardado.codigo, producto: producto ? producto.nombre : guardado.antes.nombre || "", dato: App.correcciones.campo(clave).titulo,
          antes: producto ? String(producto[clave] ?? "") : guardado.antes[clave] || "", despues: nuevo, como: estado, cuando: guardado.cuando });
      });
    });
    App.descarga.bajar(App.csv.cambios(filas), "lista-de-correcciones");
    App.mensajes.bien("Lista de cambios descargada");
  }

  App.vistaCorreccion = { montar, abrir };
})(globalThis.App = globalThis.App || {});
