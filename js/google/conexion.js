/* Habla con la aplicación web de Apps Script. No sabe nada de la pantalla. */
(function (App) {
  "use strict";

  /** Devuelve "" si la URL sirve, o la explicación de por qué no. */
  function revisarUrl(texto) {
    let url;
    try {
      url = new URL(String(texto).trim());
    } catch (error) {
      return "Debe empezar por https:// y terminar en /exec";
    }
    if (url.hostname === "docs.google.com") return "Es el enlace de la hoja. Usa la URL que termina en /exec";
    if (url.protocol !== "https:" || url.hostname !== "script.google.com") return "Debe empezar por https://script.google.com/";
    const ruta = url.pathname.replace(/\/+$/, "");
    if (ruta.endsWith("/edit")) return "Es la URL del editor. Usa la que termina en /exec";
    if (ruta.endsWith("/dev")) return "Es la URL de pruebas. Usa la que termina en /exec";
    return /^\/(?:a\/macros\/[^/]+|macros)\/s\/[^/]+\/exec$/.test(ruta) ? "" : "Debe terminar en /exec";
  }

  /** Envía una petición y devuelve la respuesta. Lanza un Error con un texto claro si algo falla. tiempo: milisegundos de espera. */
  async function enviar(url, peticion, { tiempo } = {}) {
    const control = new AbortController();
    const reloj = setTimeout(() => control.abort(), tiempo || App.ajustes.tiempoMaximo);
    let respuesta;
    try {
      // text/plain evita la consulta previa (CORS) que Apps Script no contesta.
      const resultado = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(peticion),
        credentials: "omit",
        redirect: "follow",
        signal: control.signal
      });
      respuesta = JSON.parse(await resultado.text());
    } catch (error) {
      console.error("Google Sheets:", error);
      if (error.name === "AbortError") throw new Error("Google tardó demasiado");
      if (!navigator.onLine) throw new Error("Sin internet");
      throw new Error("Google no responde. Revisa la URL y que el acceso sea «Cualquier usuario»");
    } finally {
      clearTimeout(reloj);
    }
    if (!respuesta || respuesta.ok !== true) throw new Error((respuesta && respuesta.error) || "Respuesta de Google no válida");
    if (respuesta.version !== App.ajustes.version) {
      throw new Error("El script de Google es de otra versión. Publícalo de nuevo");
    }
    // Sin esto, una columna que el script no conoce se perdería al leer la hoja.
    const falta = App.columnas.find(({ clave }) => !respuesta.columnas.includes(clave));
    if (falta) {
      throw new Error("El script de Google no tiene la columna «" + (falta.enHoja || falta.titulo) + "». Publícalo de nuevo");
    }
    return respuesta;
  }

  /** Solo se abren enlaces a hojas de cálculo de Google. */
  function enlaceSeguro(texto) {
    return /^https:\/\/docs\.google\.com\/spreadsheets\/d\/[\w-]+\/edit(#gid=\d+)?$/.test(texto || "") ? texto : "";
  }

  App.google = { revisarUrl, enviar, enlaceSeguro };
})(globalThis.App = globalThis.App || {});
