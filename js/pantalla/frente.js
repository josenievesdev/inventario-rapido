/*
 * Las columnas «En Siigo» y «Diferencia»: lo que dice Siigo de ese producto y cómo queda lo contado frente a eso.
 * Solo se muestran; no se guardan ni se escriben. Diferencia = contado − Siigo.
 */
(function (App) {
  "use strict";

  const { crear } = App.dom;
  const { mostrar } = App.numeros;

  /** La copia de Siigo de la hoja conectada, o null. */
  function catalogo() {
    const google = App.sincronizador.estado();
    return google.conectado ? App.copiaSiigo.de(google.url) : null;
  }

  /**
   * La comparación de un código Siigo con lo contado: { tipo, siigo, diferencia, producto, dicho }.
   * dicho: { texto, tipo } como se escribe en la columna «Diferencia».
   */
  function comparar(codigo, contado) {
    const copia = catalogo();
    if (codigo && !copia) {
      return { tipo: "sin-copia", siigo: null, diferencia: null, dicho: { texto: "—", tipo: "nada" } };
    }
    const frente = App.catalogo.frenteASiigo(copia, codigo, contado);
    return { ...frente, dicho: App.catalogo.describirDiferencia(frente) };
  }

  /** Las dos casillas de una fila. */
  function nueva() {
    return { siigo: crear("span", { clase: "cifra-siigo" }), diferencia: crear("span", { clase: "dif" }) };
  }

  /** codigo: el código Siigo del producto. contado: lo contado (número o null). */
  function pintar(partes, codigo, contado) {
    const r = comparar(codigo, contado);
    const firma = [r.tipo, r.siigo, r.diferencia, codigo, contado].join("|");
    if (partes.firma === firma) return;
    partes.firma = firma;
    partes.siigo.textContent = r.siigo === null ? "—" : mostrar(r.siigo);
    partes.siigo.title = explicarSiigo(r, codigo);
    partes.diferencia.textContent = r.dicho.texto;
    partes.diferencia.dataset.tipo = r.dicho.tipo;
    partes.diferencia.title = explicarDiferencia(r, contado);
  }

  function explicarSiigo(r, codigo) {
    if (r.tipo === "sin") return "Sin código Siigo: no hay con qué comparar";
    if (r.tipo === "sin-copia") return "Aún no hay copia de Siigo en este equipo";
    if (r.tipo === "falta") return "El código " + codigo + " no está en la copia de Siigo";
    if (r.siigo === null) return "Siigo no tiene la cantidad de este producto";
    return "En Siigo: la suma de todas las bodegas";
  }

  function explicarDiferencia(r, contado) {
    if (r.diferencia === null) return r.tipo === "sin-conteo" && r.siigo !== null ? "Falta lo contado" : explicarSiigo(r, "");
    const signo = r.diferencia > 0 ? "+" : r.diferencia < 0 ? "−" : "";
    return "Contado − En Siigo: " + mostrar(contado) + " − " + mostrar(r.siigo) + " = " + signo + mostrar(Math.abs(r.diferencia));
  }

  App.frente = { nueva, pintar, comparar, catalogo };
})(globalThis.App = globalThis.App || {});
