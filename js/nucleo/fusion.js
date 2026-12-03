/*
 * Reglas para juntar lo que hay en este equipo con lo que hay en Google Sheets.
 * Son funciones puras: reciben datos y devuelven datos, así se pueden probar solas.
 *
 * Estados de un producto:
 *   pendiente  falta subirlo a la hoja
 *   subido     está igual en la hoja
 *   error      Google lo rechazó (el motivo queda en "motivo")
 *   ausente    estaba en la hoja y ya no aparece
 *
 * "cambios" dice qué casillas se deben escribir: null significa la fila completa.
 */
(function (App) {
  "use strict";

  function desdeHoja(remoto, version) {
    const producto = {
      id: remoto.id, codigo: remoto.codigo,
      registrado: remoto.registrado || "", actualizado: remoto.actualizado || "",
      version: version || 1, estado: "subido", cambios: [], motivo: ""
    };
    App.columnas.forEach(({ clave, tipo }) => { producto[clave] = remoto[clave] ?? (tipo === "texto" ? "" : null); });
    return producto;
  }

  function casillasDistintas(a, b) {
    return App.columnas.map((columna) => columna.clave).filter((clave) => a[clave] !== b[clave]);
  }

  /**
   * Qué hacer con un producto cuando Google responde a un envío.
   * actual: como está ahora aquí. enviado: como estaba al enviarlo.
   */
  function trasSubir(actual, enviado, resultado) {
    if (resultado.borrado) return { quitar: true };
    const sigueIgual = actual.version === enviado.version;
    if (!resultado.ok) {
      return { producto: sigueIgual ? { ...actual, estado: "error", motivo: resultado.error || "Google no aceptó esta fila." } : actual };
    }
    const codigo = resultado.codigo || actual.codigo;
    if (sigueIgual) return { producto: { ...actual, codigo, estado: "subido", cambios: [], motivo: "" } };
    // Se editó mientras Google respondía: queda pendiente solo lo que cambió después.
    return { producto: { ...actual, codigo, estado: "pendiente", cambios: casillasDistintas(actual, enviado) } };
  }

  /** Si aquí hay un cambio sin subir en esa casilla, gana lo de aquí. */
  function esPropia(local, clave) {
    const sinSubir = local.estado === "pendiente" || local.estado === "error";
    return sinSubir && (local.cambios === null || local.cambios.includes(clave));
  }

  /**
   * Datos que aquí están y en la hoja llegaron vacíos. Si son varios de una misma columna, o la columna
   * quedó toda vacía, casi siempre es un accidente: se pregunta antes de perderlos aquí también.
   */
  function columnasVaciadas(locales, remotos) {
    const { estaVacia } = App.productos;
    return App.columnas
      .map(({ clave, titulo, enHoja }) => {
        const vacios = remotos.filter((remoto) => estaVacia(remoto[clave]));
        const ids = vacios.map(({ id }) => id).filter((id) => {
          const local = locales.get(id);
          return local && !estaVacia(local[clave]) && !esPropia(local, clave);
        });
        return { clave, titulo: enHoja || titulo, ids, toda: vacios.length === remotos.length };
      })
      .filter(({ ids, toda }) => ids.length >= App.ajustes.borradosParaPreguntar || (toda && ids.length))
      .map(({ clave, titulo, ids }) => ({ clave, titulo, ids }));
  }

  /**
   * Qué cambia aquí después de leer toda la hoja.
   * locales: Map por id. porBorrar: Set con los borrados que aún no se han enviado.
   */
  function trasLeer(locales, lectura, porBorrar) {
    const poner = [];
    const quitar = [];
    const enHoja = new Set();
    const vaciadas = columnasVaciadas(locales, lectura.productos);
    const protegidos = vaciadas.map(({ clave, ids }) => [clave, new Set(ids)]);

    lectura.productos.forEach((remoto) => {
      enHoja.add(remoto.id);
      if (porBorrar.has(remoto.id)) return;
      const local = locales.get(remoto.id);
      if (!local) { poner.push(desdeHoja(remoto)); return; }
      const deHoja = desdeHoja(remoto, local.version);
      protegidos.forEach(([clave, ids]) => { if (ids.has(remoto.id)) deHoja[clave] = local[clave]; });
      if (local.estado === "pendiente" || local.estado === "error") {
        // Aquí ganan las casillas editadas; el resto se toma de la hoja.
        const propias = local.cambios || App.columnas.map((columna) => columna.clave);
        const mezcla = { ...deHoja, estado: local.estado, cambios: local.cambios, motivo: local.motivo, actualizado: local.actualizado };
        propias.forEach((clave) => { mezcla[clave] = local[clave]; });
        if (mezcla.codigo !== local.codigo || casillasDistintas(mezcla, local).length) poner.push(mezcla);
      } else if (local.estado !== "subido" || local.codigo !== deHoja.codigo || casillasDistintas(local, deHoja).length) {
        poner.push(deHoja);
      }
    });

    const borradosEnHoja = new Set(lectura.borrados);
    const conProblema = new Set(lectura.problemas.map((problema) => problema.id));
    locales.forEach((local, id) => {
      if (enHoja.has(id) || conProblema.has(id)) return;
      if (borradosEnHoja.has(id)) quitar.push(id);
      else if (local.estado === "subido") poner.push({ ...local, estado: "ausente" });
    });
    return { poner, quitar, vaciadas };
  }

  App.fusion = { trasSubir, trasLeer, esPropia };
})(globalThis.App = globalThis.App || {});
