/*
 * El teclado de números en pantalla (celular y tablet), como el de una caja: lo que se va marcando.
 * «+» suma montones: 20 + 8 + 3. No toca la pantalla: se prueba con node --test.
 */
(function (App) {
  "use strict";

  const MONTONES = 30; // más de esto ya no es sumar montones

  /** Vacío, o con lo que ya tenía: la primera cifra lo reemplaza, como una casilla con el texto seleccionado. */
  function empezar(valor) {
    const texto = typeof valor === "number" && Number.isFinite(valor) && valor >= 0 ? String(valor).replace(".", ",") : "";
    return { terminos: [texto], intacto: texto !== "" };
  }

  /**
   * Una tecla: "0"–"9", ",", "+", "borrar" (la última cifra) o "limpiar" (todo). Devuelve un estado nuevo.
   * enteros: cuántas cifras caben antes de la coma (las del máximo de la columna); decimales: cuántas después.
   */
  function pulsar(estado, tecla, { enteros = 7, decimales = 2 } = {}) {
    const reemplaza = estado.intacto && (tecla === "," || /^\d$/.test(tecla));
    const terminos = reemplaza ? [""] : [...estado.terminos];
    const k = terminos.length - 1;
    const ultimo = terminos[k];
    if (/^\d$/.test(tecla)) {
      const [entero, decimal] = ultimo.split(",");
      if (decimal !== undefined) {
        if (decimal.length < decimales) terminos[k] = ultimo + tecla;
      } else if (entero === "0") {
        terminos[k] = tecla; // sin ceros a la izquierda
      } else if (entero.length < enteros) {
        terminos[k] = ultimo + tecla;
      }
    } else if (tecla === ",") {
      if (decimales > 0 && !ultimo.includes(",")) terminos[k] = (ultimo || "0") + ",";
    } else if (tecla === "+") {
      if (ultimo !== "" && terminos.length < MONTONES) terminos.push("");
    } else if (tecla === "borrar") {
      if (ultimo !== "") terminos[k] = ultimo.slice(0, -1);
      else if (terminos.length > 1) terminos.pop();
    } else if (tecla === "limpiar") {
      return { terminos: [""], intacto: false };
    } else {
      return estado;
    }
    return { terminos, intacto: false };
  }

  /** Lo que suma; null si no se ha marcado nada. */
  function total(estado) {
    const numeros = estado.terminos.filter((termino) => termino !== "").map((termino) => Number(termino.replace(",", ".")));
    if (!numeros.length) return null;
    return App.numeros.redondear(numeros.reduce((suma, numero) => suma + numero, 0));
  }

  /** Para la pantalla: «1.500,5»; con varios montones, «20 + 8,5». */
  function mostrar(estado) {
    return estado.terminos.map((termino) => {
      const [entero, decimal] = termino.split(",");
      const grupos = entero.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
      return decimal === undefined ? grupos : grupos + "," + decimal;
    }).join(" + ");
  }

  function sumando(estado) { return estado.terminos.length > 1; }

  App.cuenta = { empezar, pulsar, total, mostrar, sumando };
})(globalThis.App = globalThis.App || {});
