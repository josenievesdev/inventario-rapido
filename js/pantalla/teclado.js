/* Todo lo que se hace sin mouse: pasar de casilla, cambiar de fila y los atajos. */
(function (App) {
  "use strict";

  const { buscar } = App.dom;

  function montar() {
    document.addEventListener("keydown", vigilarLector, true); // antes que las casillas y las ventanas
    buscar("#tabla").addEventListener("keydown", enTabla);
    document.addEventListener("keydown", enPagina);
  }

  /* ---------- Lector de códigos de barras: escribe como un teclado, mucho más rápido que una persona ---------- */

  const ENTRE_TECLAS = 60; // ms: un lector deja menos de 60 entre una tecla y otra; a mano casi nunca
  let rafaga = null;       // teclas seguidas donde un código haría daño: { texto, ultima, deshacer }

  /**
   * Un código leído nunca puede quedar como cantidad ni como precio, ni confirmar un borrado. Se reconoce por la
   * velocidad y el Enter del final; para entonces las cifras ya entraron, así que se deshacen.
   */
  function vigilarLector(evento) {
    const enBorrado = buscar("#dialogo-borrar").open;
    const enHoja = !enBorrado && App.hojaConteo.abierta() && !evento.target.matches("input");
    const enNumero = evento.target.matches(".celda[inputmode]"); // Contado, Compra y Venta
    if (!enBorrado && !enHoja && !enNumero) { rafaga = null; return; }
    const seguida = rafaga && evento.timeStamp - rafaga.ultima <= ENTRE_TECLAS;
    if (evento.key.length === 1) {
      if (!seguida) rafaga = { texto: "", deshacer: enHoja ? App.hojaConteo.recordar() : enNumero ? recordar(evento.target) : () => {} };
      rafaga.texto += evento.key;
      rafaga.ultima = evento.timeStamp;
    } else if (evento.key === "Enter" && seguida && rafaga.texto.length >= 4) {
      evento.preventDefault();
      evento.stopPropagation();
      rafaga.deshacer();
      if (enHoja) App.hojaConteo.leido(rafaga.texto);
      else if (enNumero) App.mensajes.error("Eso fue el lector. Termina o borra esta fila antes de leer otro.", evento.target);
      else App.mensajes.pitido();
      rafaga = null;
    } else if (evento.key !== "Shift") {
      rafaga = null;
    }
  }

  /** La casilla como estaba antes de que el lector escribiera en ella. */
  function recordar(celda) {
    const { value, selectionStart, selectionEnd } = celda;
    return () => {
      celda.value = value;
      celda.setSelectionRange(selectionStart, selectionEnd);
      celda.dispatchEvent(new Event("input", { bubbles: true }));
    };
  }

  /* ---------- Dentro de la tabla ---------- */

  function enTabla(evento) {
    const celda = evento.target.closest(".celda");
    if (!celda || evento.isComposing) return;
    const accion = elegir(evento, celda);
    if (!accion) return;
    evento.preventDefault();
    accion();
  }

  const nada = () => {};

  function elegir(evento, celda) {
    if (evento.altKey) return null; // AltGr escribe símbolos como @
    const ctrl = evento.ctrlKey || evento.metaKey;
    const nueva = App.captura.contiene(celda);
    switch (evento.key) {
      case "Enter":
        if (evento.repeat) return nada; // dejar Enter oprimido no salta casillas
        if (ctrl) return nueva ? App.captura.guardar : () => terminar(celda);
        return () => pasar(celda, evento.shiftKey ? -1 : 1);
      case "Tab":
        if (ctrl) return null;
        if (evento.shiftKey && nueva && esPrimera(celda)) return null; // sale hacia los botones de arriba
        if (evento.repeat) return nada;
        return () => pasar(celda, evento.shiftKey ? -1 : 1);
      case "ArrowDown":
        if (ctrl) return nueva && App.captura.hayRepetido() ? App.captura.irAlRepetido : null;
        return () => cambiarFila(celda, 1);
      case "ArrowUp":
        return ctrl ? null : () => cambiarFila(celda, -1);
      case "ArrowLeft":
        return !ctrl && !evento.shiftKey && alInicio(celda) ? () => mover(celda, -1) : null;
      case "ArrowRight":
        return !ctrl && !evento.shiftKey && alFinal(celda) ? () => mover(celda, 1) : null;
      case "Escape":
        return () => escapar(celda, nueva);
      case "Delete":
        if (!ctrl) return null;
        return nueva ? App.captura.escapar : () => App.tabla.borrar(celda.closest("tr").dataset.id);
      case "d":
      case "D":
        if (!ctrl) return null;
        return nueva ? () => App.captura.repetirAnterior(celda) : nada;
      default:
        return null;
    }
  }

  function confirmar(celda) {
    return App.captura.contiene(celda) ? App.captura.confirmar(celda) : App.tabla.confirmar(celda);
  }

  /** Enter y Tab: siguiente casilla; al final de la fila nueva, guarda. */
  function pasar(celda, paso) {
    const fila = celda.closest("tr");
    const celdas = App.celdas.deFila(fila);
    const destino = celdas[celdas.indexOf(celda) + paso];
    const nueva = App.captura.contiene(celda);
    if (nueva && paso > 0 && !destino) { App.captura.guardar(); return; }
    const vecina = destino ? null : vecinaDe(fila, paso);
    if (!confirmar(celda) && !(nueva && paso < 0)) return;
    if (destino) { App.celdas.enfocar(destino); return; }
    if (nueva) return;
    const otras = vecina && vecina.isConnected ? App.celdas.deFila(vecina) : [];
    if (otras.length) App.celdas.enfocar(paso > 0 ? otras[0] : otras[otras.length - 1]);
    else App.captura.enfocar();
  }

  /** Flechas a los lados: se mueve sin guardar la fila nueva. */
  function mover(celda, paso) {
    const celdas = App.celdas.deFila(celda.closest("tr"));
    const destino = celdas[celdas.indexOf(celda) + paso];
    if (!destino) return;
    if (confirmar(celda) || (paso < 0 && App.captura.contiene(celda))) App.celdas.enfocar(destino);
  }

  /** Flechas arriba y abajo: misma columna en otra fila. */
  function cambiarFila(celda, paso) {
    const fila = celda.closest("tr");
    const vecina = vecinaDe(fila, paso);
    if (!vecina && App.captura.contiene(celda)) return;
    if (!confirmar(celda)) return;
    if (vecina && vecina.isConnected) App.celdas.enfocar(App.celdas.enFila(vecina, celda.dataset.clave));
    else if (fila.isConnected) celda.select(); // era la última fila: se guarda y se queda
    else App.captura.enfocar();                // al guardar dejó de cumplir el filtro
  }

  function vecinaDe(fila, paso) {
    const nueva = App.captura.fila();
    if (fila === nueva) return paso > 0 ? App.tabla.primera() : null;
    return paso > 0 ? App.tabla.siguiente(fila) : fila.previousElementSibling || nueva;
  }

  function terminar(celda) {
    if (App.tabla.confirmar(celda)) App.captura.enfocar();
  }

  function escapar(celda, nueva) {
    if (nueva) { App.captura.escapar(); return; }
    if (App.tabla.estaEditada(celda)) {
      App.tabla.deshacer(celda);
      App.mensajes.quitarError();
      celda.select();
      return;
    }
    App.filtros.limpiar();
    App.captura.enfocar();
  }

  function esPrimera(celda) { return App.celdas.deFila(celda.closest("tr"))[0] === celda; }
  function todoSeleccionado(celda) { return celda.selectionStart === 0 && celda.selectionEnd === celda.value.length; }
  function alInicio(celda) { return todoSeleccionado(celda) || (celda.selectionStart === 0 && celda.selectionEnd === 0); }
  function alFinal(celda) { return todoSeleccionado(celda) || celda.selectionStart === celda.value.length; }

  /* ---------- En toda la página ---------- */

  function enPagina(evento) {
    if (evento.defaultPrevented || document.querySelector("dialog[open]")) return;
    const ctrl = (evento.ctrlKey || evento.metaKey) && !evento.altKey;
    const tecla = String(evento.key || "").toLowerCase();
    if (evento.key === "F1") {
      evento.preventDefault();
      App.dialogos.abrirAtajos();
    } else if (evento.key === "F2") {
      evento.preventDefault();
      App.vistas.ir(App.vistas.esSiigo() ? "inventario" : "siigo");
    } else if (ctrl && tecla === "f") {
      evento.preventDefault();
      if (App.vistas.esSiigo()) App.vistaSiigo.enfocar();
      else App.sugerencias.enfocar();
    } else if (ctrl && tecla === "s") {
      evento.preventDefault();
      App.encabezado.sincronizarAhora();
    } else if (evento.altKey && !evento.ctrlKey && /^Digit[1-3]$/.test(evento.code)) {
      evento.preventDefault();
      App.filtros.elegirPorNumero(Number(evento.code.slice(-1)));
    } else if (!ctrl && !evento.altKey && !enCampo() && tecla !== " " && (tecla.length === 1 || tecla === "dead")) {
      if (!App.tactil.activo()) {
        App.captura.enfocar(); // si se hizo clic fuera, escribir vuelve a la fila nueva
        const celda = document.activeElement; // si cae en una casilla de número, esta tecla ya puede ser del lector
        if (celda.matches(".celda[inputmode]")) rafaga = { texto: evento.key, ultima: evento.timeStamp, deshacer: recordar(celda) };
      } else if (App.vistas.esSiigo()) App.vistaSiigo.enfocar({ sinTeclado: true });
      else App.sugerencias.enfocar({ sinTeclado: true }); // un lector de códigos de barras escribe en el buscador
    }
  }

  function enCampo() { return document.activeElement instanceof HTMLInputElement; }

  App.teclado = { montar };
})(globalThis.App = globalThis.App || {});
