/* Mensajes breves, globo de error en la casilla, avisos con decisión y el pitido. */
(function (App) {
  "use strict";

  const { buscar, crear } = App.dom;
  const fijos = new Map(); // id → { firma, nodo, botones }
  let caja, zona, audio;
  let ancla = null; // casilla a la que apunta el globo
  let reloj = 0;

  function montar() {
    caja = buscar("#mensaje");
    zona = buscar("#avisos");
    document.addEventListener("scroll", ubicar, { capture: true, passive: true });
    window.addEventListener("resize", ubicar);
    document.addEventListener("focusin", (evento) => { if (ancla && evento.target !== ancla) limpiar(); });
  }

  /**
   * Con una ventana abierta, el mensaje va dentro de la de encima: afuera quedaría detrás de su fondo oscuro, y los lectores
   * de pantalla no lo leerían. Sin ventanas, vuelve a la página.
   */
  function alFrente() {
    const abiertas = document.querySelectorAll("dialog[open]");
    let destino = document.body;
    if (abiertas.length) {
      const encima = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2);
      destino = (encima && encima.closest("dialog[open]")) || abiertas[abiertas.length - 1];
    }
    if (caja.parentNode !== destino) destino.append(caja);
  }

  function poner(texto, tipo, duracion, celda) {
    clearTimeout(reloj);
    if (texto) alFrente();
    ancla = celda || null;
    caja.textContent = texto;
    caja.dataset.tipo = tipo;
    caja.classList.toggle("globo", Boolean(celda));
    ubicar();
    if (duracion) reloj = setTimeout(limpiar, duracion);
  }

  /** Pone el globo bajo su casilla, o encima si no cabe. */
  function ubicar() {
    if (!ancla) return;
    const sitio = ancla.getBoundingClientRect();
    const alto = caja.offsetHeight;
    const arriba = sitio.bottom + alto + 16 > window.innerHeight;
    caja.classList.toggle("arriba", arriba);
    caja.style.setProperty("--x", Math.max(12, Math.min(sitio.left, window.innerWidth - caja.offsetWidth - 12)) + "px");
    caja.style.setProperty("--y", (arriba ? sitio.top - alto - 11 : sitio.bottom + 11) + "px");
  }

  function limpiar() { poner("", "", 0); }
  function bien(texto, duracion = 2600) { poner(texto, "bien", duracion); }
  function nota(texto, duracion = 5000) { poner(texto, "nota", duracion); }

  /** No se ve: solo lo leen los lectores de pantalla. */
  function mudo(texto) { poner(texto, "mudo", 0); }

  function error(texto, celda) {
    poner(texto, "error", celda ? 0 : 6000, celda);
    pitido();
  }

  function quitarError() { if (caja.dataset.tipo === "error") limpiar(); }

  /** Quien digita sin mirar la pantalla necesita oír que algo no pasó. */
  function pitido() {
    if (!App.ajustes.sonidoDeError) return;
    try {
      audio = audio || new AudioContext();
      const tono = audio.createOscillator();
      const volumen = audio.createGain();
      tono.frequency.value = 220;
      volumen.gain.value = 0.08;
      tono.connect(volumen).connect(audio.destination);
      tono.start();
      tono.stop(audio.currentTime + 0.16);
    } catch (fallo) {
      console.error("No se pudo reproducir el sonido", fallo);
    }
  }

  /** El «bip» de la caja del supermercado: la cámara leyó un código. */
  function bip() {
    if (!App.ajustes.sonidoAlLeer) return;
    try {
      audio = audio || new AudioContext();
      const tono = audio.createOscillator();
      const volumen = audio.createGain();
      const ahora = audio.currentTime;
      tono.frequency.value = 1850;
      volumen.gain.setValueAtTime(0.07, ahora);
      volumen.gain.exponentialRampToValueAtTime(0.0001, ahora + 0.11); // se apaga suave, sin chasquido
      tono.connect(volumen).connect(audio.destination);
      tono.start(ahora);
      tono.stop(ahora + 0.11);
    } catch (fallo) {
      console.error("No se pudo reproducir el sonido", fallo);
    }
  }

  /** En el iPhone el sonido solo arranca después de un toque: se prepara al tocar «Escanear». */
  function prepararSonido() {
    try {
      audio = audio || new AudioContext();
      if (audio.state === "suspended") audio.resume().catch(() => {});
    } catch (fallo) {
      console.error("No se pudo preparar el sonido", fallo);
    }
  }

  /** Aviso que se queda arriba hasta que se quita. botones: [{ texto, alPulsar }] */
  function fijar(id, texto, tipo, botones = []) {
    const firma = [texto, tipo, ...botones.map((boton) => boton.texto)].join("|");
    const anterior = fijos.get(id);
    if (anterior && anterior.firma === firma) {
      anterior.botones = botones; // mismo aviso: solo se actualiza lo que hacen los botones
      return;
    }
    const nodo = crear("div", { clase: "cinta " + tipo, role: tipo === "mal" ? "alert" : "status" }, crear("span", { texto }));
    botones.forEach(({ texto: rotulo }, i) => {
      const boton = crear("button", { clase: "boton", type: "button", texto: rotulo });
      boton.addEventListener("click", () => fijos.get(id).botones[i].alPulsar());
      nodo.append(boton);
    });
    if (anterior) anterior.nodo.replaceWith(nodo);
    else zona.append(nodo);
    fijos.set(id, { firma, nodo, botones });
  }

  function soltar(id) {
    const fijo = fijos.get(id);
    if (!fijo) return;
    const teniaFoco = fijo.nodo.contains(document.activeElement);
    fijo.nodo.remove();
    fijos.delete(id);
    if (teniaFoco) App.captura.enfocar();
  }

  App.mensajes = { montar, limpiar, bien, nota, mudo, error, quitarError, pitido, bip, prepararSonido, fijar, soltar };
})(globalThis.App = globalThis.App || {});
