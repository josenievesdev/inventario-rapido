/*
 * Las casillas que se escriben, en el orden en que se recorren con Enter o Tab.
 * De esta lista salen la pantalla, la validación, el CSV y lo que se envía a Google.
 *
 * titulo: como se ve en la aplicación. enHoja: como se llama en Google Sheets, si es distinto.
 *
 * Para agregar una columna: añádela aquí y también en COLUMNAS de
 * apps-script/Codigo.gs, con la misma "clave".
 */
(function (App) {
  "use strict";

  App.columnas = [
    { clave: "nombre", titulo: "Producto", tipo: "texto", maximo: 120, obligatorio: true, falta: "Falta el nombre" },
    // Con qué producto de Siigo se compara. Se llena al elegir el producto en el buscador; también se puede escribir.
    { clave: "siigo", titulo: "Código Siigo", tipo: "texto", maximo: 30, ayuda: "El código del producto en Siigo: con él se compara lo contado" },
    { clave: "sku", titulo: "SKU", tipo: "texto", maximo: 60, unico: true },
    { clave: "precioCompra", titulo: "Compra", enHoja: "Precio compra", tipo: "decimal", maximo: 999999999 },
    { clave: "precioVenta", titulo: "Venta", enHoja: "Precio venta", tipo: "decimal", maximo: 999999999 },
    // Con decimales: el cable y el alambre se cuentan por metros (28,5).
    { clave: "stock", titulo: "Contado", enHoja: "Stock contado", tipo: "decimal", maximo: 9999999, obligatorio: true, falta: "Falta lo contado",
      ayuda: "Lo que contaste en físico. Acepta decimales: 28,5 metros" }
  ];
})(globalThis.App = globalThis.App || {});
