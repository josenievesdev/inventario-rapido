/*
 * Correcciones a productos de Siigo, sin pantalla: nombre, referencia de fábrica, marca y código de barras.
 * Se guardan en este equipo (datos/cambios-siigo.js) y pasan a Siigo con su plantilla de Excel (plantilla.js).
 * Desde aquí nunca se escribe en Siigo. El código del producto no se corrige: es con lo que Siigo reconoce cada uno.
 */
(function (App) {
  "use strict";

  /** Los datos que se corrigen, con el largo que admite Siigo. Nombre y marca van en mayúsculas, como el resto del catálogo. */
  const CAMPOS = [
    { clave: "nombre", titulo: "Nombre", maximo: 100, mayusculas: true },
    { clave: "referencia", titulo: "Referencia de fábrica", maximo: 80, mayusculas: false },
    { clave: "marca", titulo: "Marca", maximo: 50, mayusculas: true },
    { clave: "barras", titulo: "Código de barras", maximo: 50, mayusculas: false }
  ];
  const CLAVES = CAMPOS.map((campo) => campo.clave);
  /** Las listas de «Revisar datos» que se corrigen aquí, con los datos que propone cada una. */
  const GRUPOS = { nombres: ["nombre"], referencias: ["referencia", "marca"] };

  function campo(clave) { return CAMPOS.find((c) => c.clave === clave); }

  /** Como queda guardado: sin espacios de más ni caracteres raros; nombre y marca en mayúsculas; el código de barras, junto. */
  function limpiar(clave, valor) {
    const texto = App.textos.limpiar(String(valor ?? "").replace(/[\u0000-\u001f\u007f]/g, " "));
    if (clave === "barras") return texto.replace(/\s+/g, "");
    return campo(clave).mayusculas ? texto.toLocaleUpperCase("es") : texto;
  }

  /** "" si está bien; si no, qué arreglar. valor ya limpio. */
  function validar(clave, valor) {
    const { titulo, maximo } = campo(clave);
    if (clave === "nombre" && !valor) return "El nombre no puede quedar vacío";
    if (valor.length > maximo) return titulo + ": Siigo admite hasta " + maximo + " letras (tiene " + valor.length + ")";
    return "";
  }

  const enSiigo = (producto, clave) => String(producto[clave] ?? "");
  const igualQueAntes = (actual, antes) => App.textos.limpiar(actual) === App.textos.limpiar(antes);
  const foto = (producto) => Object.fromEntries(CLAVES.map((clave) => [clave, enSiigo(producto, clave)]));

  /**
   * La corrección de un producto con estos valores: { codigo, valores: { dato: nuevo } (solo lo que cambia), antes: cómo estaba
   * en Siigo, saltados: [listas con «Dejar como está»], cuando }. anterior: la que ya había, para conservar sus «Dejar como está».
   * Si no queda nada (ni cambios ni saltados), null.
   */
  function registro(producto, valores, cuando, anterior = null) {
    const nuevos = {};
    CLAVES.forEach((clave) => {
      if (!Object.hasOwn(valores, clave)) return;
      const nuevo = limpiar(clave, valores[clave]);
      if (nuevo !== enSiigo(producto, clave)) nuevos[clave] = nuevo;
    });
    const saltados = anterior ? [...(anterior.saltados || [])] : [];
    if (!Object.keys(nuevos).length && !saltados.length) return null;
    return { codigo: producto.codigo, valores: nuevos, antes: foto(producto), saltados, cuando };
  }

  /**
   * «Dejar como está» en una lista (nombres o referencias): ese producto no vuelve a salir en ella mientras esos datos sigan
   * como están en Siigo. Lo que ya estaba corregido se conserva, con cómo estaba antes.
   */
  function saltar(producto, grupo, cuando, anterior = null) {
    const valores = anterior ? { ...anterior.valores } : {};
    const antes = { ...foto(producto) };
    Object.keys(valores).forEach((clave) => { antes[clave] = anterior.antes[clave] ?? antes[clave]; });
    const saltados = [...new Set([...(anterior ? anterior.saltados || [] : []), grupo])];
    return { codigo: producto.codigo, valores, antes, saltados, cuando };
  }

  /**
   * Cómo va una corrección guardada frente a Siigo (la copia del catálogo, o lo que trae la plantilla):
   * { falta: el producto ya no está, pendiente: { dato: nuevo } lo que aún hay que pasar, hechos: datos que Siigo ya tiene,
   *   cambiados: datos que en Siigo ya no están como cuando se corrigieron (alguien los cambió allá: no se pisan),
   *   saltados: las listas cuyo «Dejar como está» sigue (sus datos no han cambiado en Siigo) }.
   */
  function estado(guardado, producto) {
    const resultado = { falta: !producto, pendiente: {}, hechos: [], cambiados: [], saltados: [] };
    if (!producto) return resultado;
    Object.entries(guardado.valores || {}).forEach(([clave, nuevo]) => {
      const actual = enSiigo(producto, clave);
      if (actual.trim() === nuevo) resultado.hechos.push(clave);
      else if (igualQueAntes(actual, guardado.antes[clave] ?? "")) resultado.pendiente[clave] = nuevo;
      else resultado.cambiados.push(clave);
    });
    resultado.saltados = (guardado.saltados || []).filter((grupo) =>
      (GRUPOS[grupo] || []).every((clave) => igualQueAntes(enSiigo(producto, clave), guardado.antes[clave] ?? "")));
    return resultado;
  }

  /** La corrección sin lo que Siigo ya tiene ni los «Dejar como está» vencidos; null si ya no queda nada. */
  function recortar(guardado, como) {
    if (como.falta) return guardado;
    const quedan = Object.keys(guardado.valores || {}).filter((clave) => !como.hechos.includes(clave));
    const igual = quedan.length === Object.keys(guardado.valores || {}).length && como.saltados.length === (guardado.saltados || []).length;
    if (igual) return guardado;
    if (!quedan.length && !como.saltados.length) return null;
    return { ...guardado, valores: Object.fromEntries(quedan.map((clave) => [clave, guardado.valores[clave]])), saltados: como.saltados };
  }

  /**
   * Las guardadas frente a una copia nueva de Siigo: { cambios: [[guardada, nueva o null]] lo que hay que volver a guardar o quitar,
   * hechos: cuántas tenían algo que Siigo ya tiene }.
   */
  function repasar(catalogo, guardados) {
    const cambios = [];
    let hechos = 0;
    guardados.forEach((guardado) => {
      const como = estado(guardado, App.catalogo.porCodigo(catalogo, guardado.codigo));
      if (como.hechos.length) hechos++;
      const nueva = recortar(guardado, como);
      if (nueva !== guardado) cambios.push([guardado, nueva]);
    });
    return { cambios, hechos };
  }

  /** ¿Va este producto en esa lista por revisar? cambios: lo que propone «Revisar datos»; guardado: su corrección, si tiene. */
  function porRevisar(grupo, cambios, guardado, producto) {
    if (!GRUPOS[grupo].some((clave) => Object.hasOwn(cambios, clave))) return false;
    if (!guardado) return true;
    if (GRUPOS[grupo].some((clave) => Object.hasOwn(guardado.valores || {}, clave))) return false; // ya se decidió
    return !estado(guardado, producto).saltados.includes(grupo);
  }

  /** ¿Tiene algo por pasar a Siigo? (Los «Dejar como está» solos no pasan.) */
  function tieneCambios(guardado) { return Boolean(guardado && Object.keys(guardado.valores || {}).length); }

  App.correcciones = { CAMPOS, GRUPOS, campo, limpiar, validar, registro, saltar, estado, recortar, repasar, porRevisar, tieneCambios };
})(globalThis.App = globalThis.App || {});
