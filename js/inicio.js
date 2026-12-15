/* Arranque: prepara los datos y los conecta con la pantalla. */
(async function (App) {
  "use strict";

  const aviso = document.getElementById("sin-carga");
  const necesarios = ["columnas", "ajustes", "crearEmisor", "textos", "numeros", "productos", "consultas", "fusion", "csv", "catalogo", "precios", "cuenta",
    "lecturas", "revision", "zip", "xlsx", "plantilla", "correcciones", "respaldo", "almacen", "inventario", "copiaSiigo", "cambiosSiigo",
    "google", "sincronizador", "siigo",
    "dom", "tactil", "mensajes", "celdas", "vistas", "filtros", "frente", "tabla", "captura", "sugerencias", "ficha", "hojaConteo", "dialogos", "vistaSiigo",
    "camara", "teclado", "encabezado", "descarga", "vistaRevision", "vistaCorreccion", "vistaPlantilla", "navegacion"];
  if (!App || necesarios.some((nombre) => !App[nombre])) return; // falta un archivo: queda el aviso de la página

  if (!App.almacen.disponible()) {
    aviso.textContent = "Este navegador no permite guardar datos. Ábrelo en Chrome o Edge, fuera del modo incógnito.";
    return;
  }

  // Después de un apagón el navegador puede tardar unos segundos en reparar sus datos.
  aviso.hidden = true;
  const demora = setTimeout(() => {
    aviso.textContent = "Abriendo…";
    aviso.hidden = false;
  }, 500);

  try {
    await arrancar();
    clearTimeout(demora);
    aviso.remove();
  } catch (error) {
    clearTimeout(demora);
    console.error(error);
    aviso.textContent = "No se pudo abrir (" + error.message + "). Tus datos siguen guardados: recarga con F5.";
    aviso.hidden = false;
  }

  async function arrancar() {
    const { recuperados } = await App.almacen.preparar();
    App.inventario.iniciar();
    [App.tactil, App.mensajes, App.vistas, App.filtros, App.tabla, App.captura, App.sugerencias, App.ficha, App.hojaConteo, App.dialogos, App.vistaSiigo,
      App.camara, App.teclado, App.encabezado, App.descarga, App.vistaRevision, App.vistaCorreccion, App.vistaPlantilla, App.navegacion]
      .forEach((pieza) => pieza.montar());

    App.inventario.alCambiar(() => {
      App.tabla.pintar();
      App.captura.pintar();
      App.encabezado.pintar();
      App.sincronizador.programar();
    });
    App.filtros.alCambiar(App.tabla.pintar);
    App.sincronizador.alCambiar(() => {
      App.tabla.pintarEstados();
      App.encabezado.pintar();
    });
    App.respaldo.alCambiar(App.encabezado.pintar);

    App.tabla.pintar();
    App.encabezado.pintar();
    document.getElementById("app").hidden = false;
    App.captura.enfocar(); // con el dedo no: el teclado del sistema no sale solo
    if (recuperados) {
      App.mensajes.bien(recuperados === 1 ? "1 fila recuperada" : App.numeros.mostrar(recuperados) + " filas recuperadas", 6000);
    }
    App.sincronizador.iniciar();
    App.siigo.revisar(); // la copia de Siigo queda lista sin frenar el arranque; solo lee la hoja, no llama a Siigo
  }
})(globalThis.App);
