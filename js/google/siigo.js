/*
 * Siigo a través de la hoja: trae la copia del catálogo y, si se pide, que la hoja la actualice desde Siigo.
 * La llave de Siigo nunca pasa por aquí: vive en las Propiedades del script de Google.
 */
(function (App) {
  "use strict";

  const emisor = App.crearEmisor();
  const estado = { fase: "libre", error: "", revisado: 0, url: "" }; // fase: libre, leyendo o descargando

  function conectada() {
    const google = App.sincronizador.estado();
    return google.conectado ? google.url : "";
  }

  function cambiar(cambios) {
    Object.assign(estado, cambios);
    emisor.emitir();
  }

  /** Trae el catálogo de la hoja si cambió desde la última vez. No llama a Siigo: lee la pestaña. */
  async function revisar({ ya = false } = {}) {
    await App.copiaSiigo.cargar();
    const url = conectada();
    if (!url || estado.fase !== "libre") return;
    const reciente = url === estado.url && Date.now() - estado.revisado < App.ajustes.revisarSiigoCada * 1000;
    if (reciente && !ya) return;
    cambiar({ fase: "leyendo" });
    try {
      const copia = App.copiaSiigo.de(url);
      const respuesta = await App.google.enviar(url, { accion: "siigo", fecha: copia ? copia.fecha : "" });
      if (url !== conectada()) return; // se cambió de hoja mientras respondía
      await App.copiaSiigo.recibir(url, respuesta.siigo);
      Object.assign(estado, { error: "", revisado: Date.now(), url });
    } catch (error) {
      estado.error = traducir(error);
    } finally {
      cambiar({ fase: "libre" });
    }
  }

  /** Pide a la hoja que descargue de Siigo (uno o dos minutos) y trae el resultado. Devuelve el resumen. */
  async function actualizar() {
    const url = conectada();
    if (!url) throw new Error("Conecta Google Sheets primero");
    if (estado.fase !== "libre") throw new Error("Espera un momento: ya se está trabajando con Siigo");
    cambiar({ fase: "descargando", error: "" });
    let resumen;
    try {
      resumen = (await App.google.enviar(url, { accion: "siigoActualizar" }, { tiempo: App.ajustes.tiempoSiigo })).siigo;
    } catch (error) {
      cambiar({ fase: "libre", error: traducir(error) });
      throw new Error(estado.error);
    }
    cambiar({ fase: "libre" });
    await revisar({ ya: true });
    if (estado.error) throw new Error(estado.error);
    return resumen;
  }

  function traducir(error) {
    const texto = (error && error.message) || String(error);
    if (/^Acción desconocida/.test(texto)) return "Falta actualizar el script de Google: pega el Codigo.gs nuevo y publica una nueva versión";
    return texto;
  }

  App.siigo = {
    revisar, actualizar, alCambiar: emisor.escuchar,
    // consultada: la hoja conectada ya respondió al menos una vez si tiene catálogo
    estado: () => ({ ...estado, consultada: Boolean(estado.revisado) && estado.url === conectada() })
  };
})(globalThis.App = globalThis.App || {});
