/* Valores que se pueden cambiar sin tocar el resto del código. */
(function (App) {
  "use strict";

  App.ajustes = {
    version: 1,                   // debe coincidir con VERSION en apps-script/Codigo.gs
    sonidoDeError: true,          // pitido corto cuando una casilla está mal
    sonidoAlLeer: true,           // «bip» de caja de supermercado cuando la cámara lee un código
    filasPorPagina: 200,          // filas que se dibujan; las demás aparecen al bajar
    esperaParaSubir: 300,         // milisegundos entre guardar una fila y enviarla
    productosPorEnvio: 100,
    tiempoMaximo: 45000,          // milisegundos que se espera la respuesta de Google
    reintentos: [5, 15, 30, 60],  // segundos entre intentos cuando algo falla
    releerDespuesDe: 120,         // segundos; al volver a la ventana se lee la hoja otra vez
    borradosParaPreguntar: 3,     // datos vacíos de una columna en la hoja para preguntar antes de aceptarlos
    esperaRespaldo: 8000,         // milisegundos que se espera al segundo guardado al abrir
    esperaBorrador: 400,          // milisegundos entre escrituras de la fila a medias
    tiempoSiigo: 390000,          // milisegundos que se espera a que la hoja descargue de Siigo (Google la corta a los 6 minutos)
    revisarSiigoCada: 300,        // segundos; al abrir Siigo (F2) se pregunta a la hoja si tiene un catálogo más nuevo
    filasSiigo: 100,              // productos que se dibujan de una vez en la ventana de Siigo; los demás aparecen al bajar
    iva: 19,                      // % que se suma a la compra antes de la ganancia
    ganancias: [                  // precios de venta desde la compra: compra × IVA × (1 + porcentaje)
      { porcentaje: 30, lista: 1 }, // lista: con qué precio de Siigo se compara (1 = Precio de venta 1)
      { porcentaje: 20, lista: 2 }
    ]
  };
})(globalThis.App = globalThis.App || {});
