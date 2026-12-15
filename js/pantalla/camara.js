/*
 * Escanear con la cámara del celular, la tablet o el computador, en un recuadro como el de la caja del supermercado.
 * En Conteo, el producto leído abre su hoja de conteo; al guardarlo, la cámara vuelve sola por el siguiente.
 * En Siigo, abre el producto con su precio en grande.
 * Solo mira: no guarda fotos ni manda imágenes a ningún lado. Lee con el BarcodeDetector del navegador cuando lo trae
 * (Android) y, si no, con zxing (js/vendor), que se carga la primera vez que se abre la cámara, sin internet.
 * El navegador solo presta la cámara en páginas seguras: https, el archivo abierto con doble clic o la app instalada.
 */
(function (App) {
  "use strict";

  const { buscar, crear } = App.dom;
  const { mostrar } = App.numeros;
  const NATIVOS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "code_93", "itf", "codabar", "qr_code", "data_matrix"];
  const ZXING = ["EAN13", "EAN8", "UPCA", "UPCE", "Code128", "Code39", "Code93", "ITF", "Codabar", "QRCode", "DataMatrix"];
  const ARCHIVOS = ["../vendor/zxing-lector-wasm.js", "../vendor/zxing-lector.js"]; // desde js/pantalla, donde está este archivo
  const AQUI = document.currentScript ? document.currentScript.src : document.baseURI;
  const ANCHO_LEIDO = 960;    // píxeles a lo ancho de lo que se lee: más, y el celular se demora sin leer mejor
  const MARGEN = 0.12;        // se lee un poco alrededor del recuadro, por si el código asoma
  const PAUSA = 50;           // milisegundos entre una lectura y la siguiente
  const CONSEJO_TRAS = 7000;  // milisegundos sin leer nada para dar un consejo
  const VERDE = 450;          // milisegundos que se ve el ✓ antes de seguir
  const ENTRE_TECLAS = 60;    // un lector de barras conectado escribe más rápido que una persona (como en teclado.js)

  const FALLAS = {
    inseguro: { titulo: "La cámara necesita una página segura", texto: "El navegador solo presta la cámara si la app se abre con https o instalada. Ábrela con el enlace https." },
    soporte: { titulo: "Este navegador no deja usar la cámara", texto: "Ábrela en Chrome, Safari o Edge actualizados, o en la app instalada." },
    permiso: { titulo: "La cámara no tiene permiso", reintentar: true },
    ninguna: { titulo: "No se encontró una cámara", texto: "Conecta una cámara o usa el lector de códigos de barras.", reintentar: true },
    ocupada: { titulo: "La cámara está ocupada", texto: "Otra app o pestaña la está usando. Ciérrala y vuelve a intentar.", reintentar: true },
    apagada: { titulo: "La cámara se apagó", texto: "Vuelve a encenderla.", reintentar: true },
    lector: { titulo: "No se pudo preparar el lector de códigos", texto: "Vuelve a intentar. Si sigue igual, recarga la página.", reintentar: true },
    otra: { titulo: "No se pudo abrir la cámara", texto: "Vuelve a intentar.", reintentar: true }
  };

  let ventana, video, marco, ayuda, barras, aviso, falla, luz, cambiar, modoTexto, boton;
  const lecturas = App.lecturas.crear();
  let lector = null;      // promesa de { tipo, leer(lienzo, contexto) }: se prepara una vez
  let flujo = null;       // la cámara encendida
  let sesion = 0;         // cada encendido: lo que llegue tarde de uno anterior se descarta
  let modo = "conteo";    // o "siigo": lo dice la vista en que se abrió; "captura" al leer para una casilla
  let captura = null;     // en "captura": { capturar(texto), escribir() } de quien la abrió
  let hayCamara = false;  // con teclado y mouse, el botón sale solo si el equipo tiene cámara
  let camaras = [];       // las que se recorren con «Cambiar de cámara»
  let elegida = "";       // la que se eligió a mano (deviceId)
  let entregado = null;   // con el dedo, en Conteo: { texto } que abrió la hoja de conteo; al guardarla, vuelve la cámara
  let guardado = null;    // el producto que se guardó desde esa hoja
  let tecleado = { texto: "", ultima: 0 };

  function montar() {
    ventana = buscar("#camara");
    video = buscar("#cam-video");
    marco = buscar("#cam-marco");
    ayuda = buscar("#cam-ayuda");
    barras = buscar("#cam-barras");
    aviso = buscar("#cam-aviso");
    falla = buscar("#cam-falla");
    luz = buscar("#cam-luz");
    cambiar = buscar("#cam-cambiar");
    modoTexto = buscar("#cam-modo");
    boton = buscar("#escanear");
    boton.addEventListener("click", () => abrir());
    buscar("#cam-cerrar").addEventListener("click", cerrar);
    buscar("#cam-escribir").addEventListener("click", escribir);
    luz.addEventListener("click", alternarLuz);
    cambiar.addEventListener("click", otraCamara);
    ventana.addEventListener("close", detener); // con ✕, Esc, «atrás» o al leer: la cámara se apaga
    ventana.addEventListener("keydown", alPulsar);
    document.addEventListener("visibilitychange", alOcultar);
    App.hojaConteo.alGuardar((producto) => { if (entregado) guardado = producto; });
    App.hojaConteo.alCerrar(alCerrarConteo);
    App.tactil.alCambiar(pintarBoton);
    const medios = navigator.mediaDevices;
    if (medios && medios.addEventListener) medios.addEventListener("devicechange", revisarCamaras);
    revisarCamaras();
  }

  /* ---------- El botón «Escanear» ---------- */

  /** Con el dedo siempre (un celular o una tablet tiene cámara; si algo falla, al tocarlo se dice qué). Con mouse, si hay cámara. */
  function disponible() { return App.tactil.activo() || hayCamara; }

  function pintarBoton() { boton.hidden = !disponible(); }

  function revisarCamaras() {
    const medios = navigator.mediaDevices;
    if (!medios || !medios.enumerateDevices) { pintarBoton(); return; }
    medios.enumerateDevices().then((lista) => {
      hayCamara = lista.some((aparato) => aparato.kind === "videoinput");
      pintarBoton();
    }, () => pintarBoton());
  }

  /* ---------- Abrir y cerrar ---------- */

  /**
   * ultimo: { texto, nombre, stock } lo recién guardado; se muestra, y ese código no se relee mientras siga enfrente.
   * capturar(texto): solo leer un código para una casilla (el código de barras de un producto que se corrige), sin buscarlo
   * en Siigo; escribir(): lo que hace «Escribir el código» en ese caso. para: el producto, para el título.
   */
  function abrir({ ultimo = null, capturar = null, escribir: alEscribir = null, para = "" } = {}) {
    if (ventana.open) return;
    captura = capturar ? { capturar, escribir: alEscribir } : null;
    modo = captura ? "captura" : App.vistas.esSiigo() ? "siigo" : "conteo";
    App.mensajes.prepararSonido(); // en el iPhone, el «bip» solo suena si se preparó con este toque
    lecturas.olvidar();
    if (ultimo) lecturas.recordar(ultimo.texto, performance.now());
    ventana.dataset.modo = modo;
    modoTexto.textContent = { siigo: "Siigo · ver precio", conteo: "Para contar", captura: "Código de barras" + (para ? " · " + para : "") }[modo];
    if (captura) barras.textContent = "Lo leído queda en su casilla. Revísalo y guarda.";
    else pintarBarras();
    pintarAviso(ultimo ? avisoGuardado(ultimo) : null);
    tecleado = { texto: "", ultima: 0 };
    ventana.showModal();
    encender();
  }

  /** Se apaga ya: el aviso «close» del navegador llega después, cuando la hoja de conteo ya se abrió. */
  function cerrar() {
    if (!ventana.open) return;
    ventana.close();
    detener();
  }

  /** Al cerrarse: se apaga la cámara (la luz verde del equipo también). */
  function detener() {
    sesion++;
    apagar();
  }

  /** «Escribir el código»: sin cámara, al buscador de la vista (o a la casilla que la abrió), con el teclado del sistema. */
  function escribir() {
    const destino = captura;
    cerrar();
    if (destino) { if (destino.escribir) destino.escribir(); return; }
    if (App.vistas.esSiigo()) App.vistaSiigo.enfocar();
    else App.sugerencias.enfocar();
  }

  /** Al pasar a otra app, la cámara se suelta; al volver, se enciende otra vez. */
  function alOcultar() {
    if (!ventana.open || ["falla", "leido"].includes(ventana.dataset.estado)) return;
    if (document.hidden) detener();
    else encender();
  }

  /* ---------- Encender ---------- */

  async function encender() {
    const mia = ++sesion;
    apagar();
    falla.hidden = true;
    ventana.dataset.estado = "abriendo";
    decir("Abriendo la cámara…");
    const medios = navigator.mediaDevices;
    if (!window.isSecureContext) { fallar("inseguro"); return; }
    if (!medios || !medios.getUserMedia) { fallar("soporte"); return; }
    const cargando = prepararLector(); // mientras se da el permiso
    cargando.catch(() => {});          // si falla, se dice más abajo
    let camara;
    try {
      camara = await pedirCamara();
    } catch (error) {
      if (mia !== sesion) return;
      if (elegida && error.name === "OverconstrainedError") { elegida = ""; encender(); return; } // la elegida ya no está
      console.error(error);
      fallar(falloDeCamara(error));
      return;
    }
    if (mia !== sesion || !ventana.open) { camara.getTracks().forEach((pista) => pista.stop()); return; }
    flujo = camara;
    const pista = camara.getVideoTracks()[0];
    if (pista) pista.addEventListener("ended", () => { if (mia === sesion && ventana.open) fallar("apagada"); });
    video.srcObject = camara;
    video.play().catch(() => {}); // muda y en línea: el iPhone la deja correr sin otro toque
    pintarControles(pista);
    ventana.dataset.estado = "preparando";
    decir("Preparando el lector…");
    let decodificador;
    try {
      decodificador = await cargando;
    } catch (error) {
      if (mia !== sesion) return;
      console.error(error);
      fallar("lector");
      return;
    }
    if (mia !== sesion || !ventana.open) return;
    ventana.dataset.estado = "buscando";
    ventana.dataset.lector = decodificador.tipo;
    decir("Pon el código de barras dentro del recuadro");
    leerCuadros(mia, decodificador);
  }

  /** La de atrás, en buena resolución: los códigos pequeños necesitan detalle. */
  function pedirCamara() {
    const imagen = { width: { ideal: 1920 }, height: { ideal: 1080 } };
    if (elegida) imagen.deviceId = { exact: elegida };
    else imagen.facingMode = { ideal: "environment" };
    return navigator.mediaDevices.getUserMedia({ audio: false, video: imagen });
  }

  function apagar() {
    if (flujo) flujo.getTracks().forEach((pista) => pista.stop());
    flujo = null;
    video.srcObject = null;
    luz.setAttribute("aria-pressed", "false");
  }

  /** La linterna (si la cámara tiene), el enfoque continuo y, con más de una cámara, el botón para cambiar. */
  function pintarControles(pista) {
    const puede = pista && pista.getCapabilities ? pista.getCapabilities() : {};
    luz.hidden = !puede.torch;
    if (Array.isArray(puede.focusMode) && puede.focusMode.includes("continuous")) {
      pista.applyConstraints({ advanced: [{ focusMode: "continuous" }] }).catch(() => {});
    }
    navigator.mediaDevices.enumerateDevices().then((lista) => {
      const todas = lista.filter((aparato) => aparato.kind === "videoinput");
      const traseras = todas.filter((aparato) => /back|rear|trasera|posterior|environment/i.test(aparato.label));
      camaras = traseras.length > 1 ? traseras : todas;
      cambiar.hidden = camaras.length < 2;
    }, () => { cambiar.hidden = true; });
  }

  async function alternarLuz() {
    const pista = flujo && flujo.getVideoTracks()[0];
    if (!pista) return;
    const encendida = luz.getAttribute("aria-pressed") !== "true";
    try {
      await pista.applyConstraints({ advanced: [{ torch: encendida }] });
      luz.setAttribute("aria-pressed", String(encendida));
    } catch (error) {
      console.error(error);
      luz.hidden = true;
    }
  }

  function otraCamara() {
    if (camaras.length < 2) return;
    const pista = flujo && flujo.getVideoTracks()[0];
    const actual = pista && pista.getSettings ? pista.getSettings().deviceId : "";
    const i = camaras.findIndex((camara) => camara.deviceId === actual);
    elegida = camaras[(i + 1) % camaras.length].deviceId;
    encender();
  }

  /* ---------- El lector: el del navegador o zxing ---------- */

  function prepararLector() {
    if (!lector) lector = elegirLector().catch((error) => { lector = null; throw error; }); // si falló, se reintenta al abrir otra vez
    return lector;
  }

  async function elegirLector() {
    if (typeof globalThis.BarcodeDetector === "function") {
      try {
        const propios = await globalThis.BarcodeDetector.getSupportedFormats();
        const formatos = NATIVOS.filter((formato) => propios.includes(formato));
        if (formatos.includes("ean_13") && formatos.includes("code_128")) {
          const detector = new globalThis.BarcodeDetector({ formats: formatos });
          return {
            tipo: "nativo",
            leer: async (lienzo) => (await detector.detect(lienzo)).map((codigo) => ({ texto: codigo.rawValue, formato: codigo.format }))
          };
        }
      } catch (error) {
        console.error("El lector del navegador no sirvió; se usa zxing", error);
      }
    }
    if (!globalThis.ZXingWASM || !globalThis.ZXING_LECTOR_WASM) for (const archivo of ARCHIVOS) await cargarArchivo(archivo);
    const zxing = globalThis.ZXingWASM;
    if (!zxing || !globalThis.ZXING_LECTOR_WASM) throw new Error("Falta el lector de códigos (js/vendor)");
    // El .wasm se le entrega ya leído: así no lo busca en internet.
    const bytes = deBase64(globalThis.ZXING_LECTOR_WASM);
    await zxing.prepareZXingModule({ overrides: { wasmBinary: bytes.buffer }, fireImmediately: true });
    globalThis.ZXING_LECTOR_WASM = null; // 1,3 MB de texto que ya no hacen falta: el lector queda listo para siempre
    const opciones = { formats: ZXING, tryInvert: false, maxNumberOfSymbols: 4 };
    return {
      tipo: "zxing",
      leer: async (lienzo, contexto) => {
        const imagen = contexto.getImageData(0, 0, lienzo.width, lienzo.height);
        return (await zxing.readBarcodes(imagen, opciones)).filter((r) => r.isValid).map((r) => ({ texto: r.text, formato: r.format }));
      }
    };
  }

  function cargarArchivo(ruta) {
    return new Promise((listo, fallo) => {
      const archivo = document.createElement("script");
      archivo.src = new URL(ruta, AQUI).href;
      archivo.onload = listo;
      archivo.onerror = () => fallo(new Error("No se pudo cargar " + ruta));
      document.head.append(archivo);
    });
  }

  function deBase64(texto) {
    if (typeof Uint8Array.fromBase64 === "function") return Uint8Array.fromBase64(texto);
    const binario = atob(texto);
    const bytes = new Uint8Array(binario.length);
    for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
    return bytes;
  }

  /* ---------- Leer ---------- */

  async function leerCuadros(mia, decodificador) {
    const lienzo = document.createElement("canvas");
    const contexto = lienzo.getContext("2d", { willReadFrequently: true });
    const desde = performance.now();
    let aconsejado = false;
    while (mia === sesion) {
      if (video.readyState >= 2 && video.videoWidth && recortar(lienzo, contexto)) {
        let codigos = [];
        try {
          codigos = await decodificador.leer(lienzo, contexto);
        } catch (error) {
          console.error(error);
        }
        if (mia !== sesion) return;
        const nuevos = lecturas.ver(codigos, performance.now());
        if (nuevos.length && resolver(nuevos)) return; // encontrado: la cámara se cierra
      }
      if (!aconsejado && aviso.hidden && performance.now() - desde > CONSEJO_TRAS) {
        aconsejado = true;
        decir(consejo());
      }
      await new Promise((seguir) => setTimeout(seguir, PAUSA));
    }
  }

  /** Lo que se ve dentro del recuadro (y un poco alrededor), del cuadro actual del video, al lienzo. */
  function recortar(lienzo, contexto) {
    const ancho = video.videoWidth;
    const alto = video.videoHeight;
    const pantalla = video.getBoundingClientRect();
    const recuadro = marco.getBoundingClientRect();
    if (!pantalla.width || !recuadro.width) return false;
    const escala = Math.max(pantalla.width / ancho, pantalla.height / alto); // el video llena la pantalla (object-fit: cover)
    const izquierda = pantalla.left + (pantalla.width - ancho * escala) / 2;
    const arriba = pantalla.top + (pantalla.height - alto * escala) / 2;
    const x0 = Math.max(0, (recuadro.left - recuadro.width * MARGEN - izquierda) / escala);
    const y0 = Math.max(0, (recuadro.top - recuadro.height * MARGEN - arriba) / escala);
    const x1 = Math.min(ancho, (recuadro.right + recuadro.width * MARGEN - izquierda) / escala);
    const y1 = Math.min(alto, (recuadro.bottom + recuadro.height * MARGEN - arriba) / escala);
    if (x1 - x0 < 16 || y1 - y0 < 16) return false;
    const reduccion = Math.min(1, ANCHO_LEIDO / (x1 - x0));
    const w = Math.round((x1 - x0) * reduccion);
    const h = Math.round((y1 - y0) * reduccion);
    if (lienzo.width !== w || lienzo.height !== h) { lienzo.width = w; lienzo.height = h; }
    contexto.drawImage(video, x0, y0, x1 - x0, y1 - y0, 0, 0, w, h);
    return true;
  }

  /** Lo leído, contra el catálogo de Siigo. Devuelve true si se encontró: la cámara se cierra. Para una casilla, va directo. */
  function resolver(textos) {
    if (captura) { capturado(textos[0]); return true; }
    const copia = App.frente.catalogo();
    for (const texto of textos) {
      const productos = App.catalogo.porLectura(copia, texto);
      if (productos.length) { encontrado(texto, productos); return true; }
    }
    noEsta(textos[0], copia);
    return false;
  }

  function encontrado(texto, productos) {
    const mia = ++sesion; // deja de leer
    App.mensajes.bip();
    vibrar(35);
    video.pause(); // queda la imagen de lo que se leyó, con el ✓
    ventana.dataset.estado = "leido";
    pintarAviso(null);
    decir("Leído: " + (productos.length === 1 ? productos[0].nombre || texto : texto));
    setTimeout(() => {
      if (mia !== sesion || !ventana.open) return; // se cerró a mano mientras tanto
      cerrar();
      entregar(texto, productos);
    }, VERDE);
  }

  /** Leído para una casilla: el ✓ un instante y lo leído a quien abrió la cámara. */
  function capturado(texto) {
    const mia = ++sesion;
    const destino = captura;
    App.mensajes.bip();
    vibrar(35);
    video.pause();
    ventana.dataset.estado = "leido";
    pintarAviso(null);
    decir("Leído: " + texto);
    setTimeout(() => {
      if (mia !== sesion || !ventana.open) return;
      cerrar();
      destino.capturar(texto);
    }, VERDE);
  }

  function entregar(texto, productos) {
    if (modo === "siigo") { App.vistaSiigo.verLeido(productos.length === 1 ? productos[0] : null, texto); return; }
    if (productos.length > 1) { App.sugerencias.mostrarLista(texto); return; }
    App.sugerencias.contar(productos[0]);
    // Con el dedo se abrió su hoja de conteo: al guardarla, la cámara vuelve por el siguiente.
    entregado = App.hojaConteo.abierta() ? { texto } : null;
    guardado = null;
  }

  /** La hoja de conteo que abrió la cámara se cerró: si se guardó, la cámara vuelve, con lo guardado a la vista. */
  function alCerrarConteo() {
    const antes = entregado;
    const producto = guardado;
    entregado = null;
    guardado = null;
    if (!antes || !producto || App.vistas.esSiigo() || !App.tactil.activo()) return;
    abrir({ ultimo: { texto: antes.texto, nombre: producto.nombre, stock: producto.stock } });
  }

  function noEsta(texto, copia) {
    App.mensajes.pitido();
    vibrar([60, 50, 60]);
    pintarAviso(avisoFalta(texto, copia));
    decir("Ese código no está en Siigo");
  }

  /* ---------- Lo que se dice en pantalla ---------- */

  function decir(texto) { ayuda.textContent = texto; }

  function consejo() {
    return "¿No lee? Aleja un poco " + (App.tactil.activo() ? "el celular" : "el producto") + " hasta que el código se vea nítido" +
      (luz.hidden ? "." : ", o prende la linterna.");
  }

  /** Cuántos productos de Siigo tienen código de barras: los que no, la cámara no los encuentra. */
  function pintarBarras() {
    const copia = App.frente.catalogo();
    const total = copia ? copia.productos.length : 0;
    const con = App.catalogo.conBarras(copia);
    if (!total) barras.textContent = "";
    else if (!con) barras.textContent = "Ningún producto de Siigo tiene código de barras: solo se encuentran por su código o referencia.";
    else barras.textContent = mostrar(con) + " de " + mostrar(total) + " productos de Siigo tienen código de barras";
  }

  function pintarAviso(nodo) {
    aviso.replaceChildren(...(nodo ? [nodo] : []));
    aviso.hidden = !nodo;
  }

  /** Lo recién guardado, arriba de «Escribir el código», mientras se busca el siguiente. */
  function avisoGuardado(ultimo) {
    return crear("div", { clase: "cam-guardado" },
      App.dom.icono("listo"),
      crear("span", {}, crear("small", { texto: "Guardado" }), ultimo.nombre || ""),
      crear("b", { texto: mostrar(ultimo.stock) }));
  }

  function avisoFalta(texto, copia) {
    const botones = [accion("Buscar por nombre", "principal", escribir)];
    if (modo === "conteo" && App.tactil.activo()) {
      botones.push(accion("Contar sin Siigo", "", () => {
        cerrar();
        App.hojaConteo.abrirNuevo("", { sku: texto });
        entregado = App.hojaConteo.abierta() ? { texto } : null;
        guardado = null;
      }));
    }
    return crear("div", { clase: "cam-falta", role: "alert" },
      App.dom.icono("alerta"),
      crear("p", { clase: "cam-falta-titulo", texto: copia ? "Ningún producto de Siigo tiene este código" : "No hay catálogo de Siigo en este equipo" }),
      crear("p", { clase: "cam-codigo", texto }),
      crear("p", { clase: "cam-falta-nota", texto: copia
        ? "Si el producto sí está en Siigo, puede que le falte el código de barras: búscalo por nombre."
        : "Conecta Google Sheets y descarga el catálogo de Siigo." }),
      crear("div", { clase: "cam-botones" }, ...botones));
  }

  function fallar(tipo) {
    sesion++;
    apagar();
    const que = FALLAS[tipo] || FALLAS.otra;
    ventana.dataset.estado = "falla";
    decir("");
    pintarAviso(null);
    const botones = [];
    if (que.reintentar) botones.push(accion("Intentar otra vez", "principal", encender));
    botones.push(accion("Escribir el código", que.reintentar ? "" : "principal", escribir));
    falla.replaceChildren(
      App.dom.icono("alerta"),
      crear("h3", { texto: que.titulo }),
      crear("p", { texto: que.texto || comoDarPermiso() }),
      crear("div", { clase: "cam-botones" }, ...botones));
    falla.hidden = false;
    botones[0].focus();
  }

  function falloDeCamara(error) {
    const nombre = error && error.name;
    if (["NotAllowedError", "SecurityError", "PermissionDeniedError"].includes(nombre)) return "permiso";
    if (["NotFoundError", "DevicesNotFoundError", "OverconstrainedError"].includes(nombre)) return "ninguna";
    if (["NotReadableError", "TrackStartError", "AbortError"].includes(nombre)) return "ocupada";
    return "otra";
  }

  /** Dónde se da el permiso, según el equipo. */
  function comoDarPermiso() {
    const agente = navigator.userAgent;
    const capacitor = globalThis.Capacitor;
    if (capacitor && capacitor.isNativePlatform && capacitor.isNativePlatform()) {
      return "Dale permiso en los Ajustes del teléfono › Apps › Inventario › Permisos › Cámara, y vuelve a intentar.";
    }
    if (/iP(hone|ad|od)/.test(agente) || (/Macintosh/.test(agente) && navigator.maxTouchPoints > 1)) {
      return "En el iPhone: toca «aA» junto a la dirección › Ajustes del sitio web › Cámara › Permitir. O en Ajustes › Safari › Cámara.";
    }
    if (/Android/.test(agente)) return "Toca el ícono junto a la dirección › Permisos › Cámara › Permitir, y vuelve a intentar.";
    if (/Electron/.test(agente)) return "En Windows: Configuración › Privacidad y seguridad › Cámara, y deja que las apps de escritorio la usen.";
    return "Permite la cámara en el ícono junto a la dirección. En Windows, revisa también Configuración › Privacidad y seguridad › Cámara.";
  }

  function accion(texto, clase, alPulsar) {
    const nodo = crear("button", { clase: "boton" + (clase ? " " + clase : ""), type: "button", texto });
    nodo.addEventListener("click", alPulsar);
    return nodo;
  }

  function vibrar(patron) { if (navigator.vibrate) navigator.vibrate(patron); }

  /** Un lector de barras conectado, con la cámara abierta: lo que escribe se toma como una lectura más. */
  function alPulsar(evento) {
    if (evento.ctrlKey || evento.metaKey || evento.altKey || evento.isComposing) return;
    const rapido = evento.timeStamp - tecleado.ultima < ENTRE_TECLAS;
    if (evento.key.length === 1 && evento.key !== " ") {
      tecleado = { texto: (rapido ? tecleado.texto : "") + evento.key, ultima: evento.timeStamp };
      evento.preventDefault();
    } else if (evento.key === "Enter" && rapido && tecleado.texto.length >= 4) {
      evento.preventDefault();
      const texto = tecleado.texto;
      tecleado = { texto: "", ultima: 0 };
      resolver([texto]);
    }
  }

  App.camara = { montar, abrir, cerrar, disponible };
})(globalThis.App = globalThis.App || {});
