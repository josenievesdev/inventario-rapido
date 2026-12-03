/* Reglas de un producto: código, lectura de casillas y validación. No toca la pantalla. */
(function (App) {
  "use strict";

  function formatoCodigo(numero) {
    return String(numero).padStart(4, "0");
  }

  /** Devuelve -1 cuando el código no es numérico. */
  function numeroDeCodigo(codigo) {
    return /^\d+$/.test(codigo) ? Number(codigo) : -1;
  }

  function estaVacia(valor) {
    return valor === null || valor === undefined || valor === "";
  }

  /** Convierte lo escrito en un dato limpio: { valor } o { error }. */
  function leerCasilla(columna, texto) {
    if (columna.tipo === "texto") {
      const valor = App.textos.limpiar(texto).slice(0, columna.maximo);
      return valor.startsWith("=") ? { error: "No puede empezar con =" } : { valor };
    }
    const numero = App.numeros.leer(texto);
    if (numero === null) return { valor: null };
    const entero = columna.tipo === "entero";
    if (Number.isNaN(numero) || (entero && !Number.isInteger(numero))) {
      return { error: entero ? "Debe ser un número entero" : "Número no válido" };
    }
    if (numero > columna.maximo) {
      return { error: "Muy grande. ¿Es un código de barras?" };
    }
    return { valor: App.numeros.redondear(numero) };
  }

  function mostrarCasilla(columna, valor) {
    if (estaVacia(valor)) return "";
    return columna.tipo === "texto" ? valor : App.numeros.mostrar(valor);
  }

  /**
   * Revisa una casilla.
   * - exigir: si una casilla obligatoria vacía cuenta como error.
   * - buscarRepetido(columna, valor): devuelve el producto que ya usa ese valor.
   */
  function revisarCasilla(columna, texto, { exigir, buscarRepetido }) {
    const lectura = leerCasilla(columna, texto);
    if (lectura.error) return lectura;
    if (exigir && columna.obligatorio && estaVacia(lectura.valor)) return { error: columna.falta };
    if (columna.unico && !estaVacia(lectura.valor)) {
      const repetido = buscarRepetido(columna, lectura.valor);
      if (repetido) return { error: "Ya existe: " + repetido.codigo + " · " + repetido.nombre, repetido };
    }
    return lectura;
  }

  /** Revisa la fila completa: { valores, errores: [{ clave, error, repetido }] }. */
  function revisarFila(textos, buscarRepetido) {
    const valores = {};
    const errores = [];
    App.columnas.forEach((columna) => {
      const revision = revisarCasilla(columna, textos[columna.clave], { exigir: true, buscarRepetido });
      if (revision.error) errores.push({ clave: columna.clave, error: revision.error, repetido: revision.repetido });
      else valores[columna.clave] = revision.valor;
    });
    return { valores, errores };
  }

  App.productos = { formatoCodigo, numeroDeCodigo, estaVacia, leerCasilla, mostrarCasilla, revisarCasilla, revisarFila };
})(globalThis.App = globalThis.App || {});
