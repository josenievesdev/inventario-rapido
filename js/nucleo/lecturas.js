/*
 * Lo que ve la cámara, cuadro por cuadro, hasta volverlo una lectura segura. Sin pantalla: se prueba con node --test.
 * Un código con dígito de control (EAN, UPC, Code 128, QR…) vale a la primera; uno sin él (Code 39, ITF, Codabar)
 * tiene que salir igual en dos cuadros seguidos. Lo ya leído no se repite mientras siga frente a la cámara.
 */
(function (App) {
  "use strict";

  const CON_CONTROL = /^(ean|upc|isbn|code128|code93|qr|microqr|rmqr|datamatrix|pdf417|aztec|databar|itf14)/;
  const LARGO_MAXIMO = 80; // un código de producto nunca es tan largo: lo demás (un enlace en un QR) no se busca

  /** "EAN-13", "ean_13" y "EAN13" son lo mismo: "ean13". */
  function formato(nombre) {
    return String(nombre || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  }

  /** ¿El código trae con qué revisarse a sí mismo? Entonces una lectura basta. */
  function conControl(nombre) {
    return CON_CONTROL.test(formato(nombre));
  }

  /** Lo que se busca: sin espacios en los bordes ni caracteres de control. */
  function limpiar(texto) {
    return String(texto === null || texto === undefined ? "" : texto).replace(/[\u0000-\u001f\u007f]/g, "").trim();
  }

  /**
   * repetirTras: milisegundos que un código ya leído tiene que estar fuera de la cámara para leerse otra vez.
   * veces: cuadros seguidos en que debe salir igual un código sin dígito de control.
   */
  function crear({ repetirTras = 1200, veces = 2 } = {}) {
    const recientes = new Map(); // texto → última vez que se vio, ya entregado
    let dudoso = null;           // { texto, veces }: sin dígito de control, esperando el cuadro siguiente

    /**
     * codigos: [{ texto, formato }] de un cuadro; ahora: milisegundos.
     * Devuelve los textos nuevos y seguros de este cuadro (casi siempre uno o ninguno).
     */
    function ver(codigos, ahora) {
      recientes.forEach((visto, texto) => { if (ahora - visto > repetirTras) recientes.delete(texto); });
      const nuevos = [];
      let siguiente = null;
      (codigos || []).forEach((codigo) => {
        const texto = limpiar(codigo && codigo.texto);
        if (!texto || texto.length > LARGO_MAXIMO || nuevos.includes(texto)) return;
        if (recientes.has(texto)) { recientes.set(texto, ahora); return; } // sigue enfrente: no se repite
        if (conControl(codigo.formato)) { nuevos.push(texto); return; }
        const cuenta = dudoso && dudoso.texto === texto ? dudoso.veces + 1 : 1;
        if (cuenta >= veces) nuevos.push(texto);
        else if (!siguiente) siguiente = { texto, veces: cuenta };
      });
      dudoso = siguiente;
      nuevos.forEach((texto) => recientes.set(texto, ahora));
      return nuevos;
    }

    /** Ese código ya se usó: no vuelve a salir hasta que se aparte de la cámara. */
    function recordar(texto, ahora) {
      const limpio = limpiar(texto);
      if (limpio) recientes.set(limpio, ahora);
    }

    function olvidar() {
      recientes.clear();
      dudoso = null;
    }

    return { ver, recordar, olvidar };
  }

  App.lecturas = { crear, formato, conControl, limpiar };
})(globalThis.App = globalThis.App || {});
