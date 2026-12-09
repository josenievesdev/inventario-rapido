/*
 * La ficha debajo de la tabla: todo el producto en el que estás, con el nombre completo, las bodegas de Siigo,
 * la resta Contado − En Siigo = Diferencia y los precios de venta con ganancia. Solo se muestra.
 * Sigue a la fila donde está el cursor; mientras se elige en el buscador de arriba, muestra ese producto de Siigo.
 */
(function (App) {
  "use strict";

  const { buscar, crear } = App.dom;
  const { mostrar } = App.numeros;
  let caja;
  let objetivo = "captura"; // "captura" (la fila nueva) o el id de una fila guardada
  let previa = null;        // producto de Siigo resaltado en el buscador de arriba
  let firma = "";

  function montar() {
    caja = buscar("#ficha");
    buscar("#tabla").addEventListener("focusin", (evento) => {
      const tr = evento.target.closest("tr");
      const nuevo = !tr ? objetivo : tr.id === "captura" ? "captura" : tr.dataset.id || objetivo;
      if (nuevo === objetivo) return;
      objetivo = nuevo;
      pintar();
    });
    [App.captura, App.inventario, App.copiaSiigo, App.sincronizador].forEach((fuente) => fuente.alCambiar(pintar));
    pintar();
  }

  /** El producto de Siigo que se está mirando en el buscador de arriba; null para volver a la fila. */
  function verSiigo(producto) {
    previa = producto || null;
    pintar();
  }

  function pintar() {
    if (!caja) return;
    const descripcion = previa ? deSiigo(previa) : deFila(datosDeFila());
    const nueva = JSON.stringify(descripcion);
    if (nueva === firma) return;
    firma = nueva;
    dibujar(descripcion);
  }

  /* ---------- Qué se muestra ---------- */

  /** Los datos de la fila donde está el cursor; si esa fila ya no existe, los de la fila nueva. */
  function datosDeFila() {
    if (objetivo !== "captura") {
      const producto = App.inventario.obtener(objetivo);
      if (producto) return { ...producto, nueva: false };
      objetivo = "captura";
    }
    const fila = App.captura.fila();
    const datos = { codigo: App.inventario.siguienteCodigo(), nueva: true };
    App.columnas.forEach((columna) => {
      const lectura = App.productos.leerCasilla(columna, App.celdas.enFila(fila, columna.clave).value);
      datos[columna.clave] = lectura.error ? null : lectura.valor;
    });
    return datos;
  }

  function deFila(datos) {
    if (datos.nueva && !datos.nombre && !datos.siigo) {
      return { vacia: "Busca arriba el producto que vas a contar (Ctrl+F). Aquí verás su nombre completo, sus bodegas en Siigo y la diferencia." };
    }
    const r = App.frente.comparar(datos.siigo, datos.stock);
    const s = r.producto;
    const claves = [datos.nueva ? { nombre: "Fila nueva", valor: datos.codigo, clase: "nueva" } : { nombre: "Código", valor: datos.codigo }];
    if (datos.siigo) claves.push({ nombre: "Código Siigo", valor: datos.siigo });
    if (s && s.referencia) claves.push({ nombre: "Ref.", valor: s.referencia });
    else if (datos.sku) claves.push({ nombre: "SKU", valor: datos.sku });
    if (s) claves.push(...unidad(s));
    const contado = { titulo: "Contado", valor: cantidad(datos.stock) };
    if (!s) return { claves, nombre: datos.nombre || "(sin nombre)", datos: [contado, ...precios(datos.precioCompra, null)], nota: nota(r, datos.siigo) };
    return {
      claves, nombre: datos.nombre || s.nombre,
      datos: [contado, ...resta(r), ...bodegas(s), ...precios(datos.precioCompra, s)],
      nota: r.siigo === null ? "Siigo no tiene la cantidad de este producto." : ""
    };
  }

  /** El producto de Siigo resaltado en el buscador de arriba; si ya se contó, con su diferencia. */
  function deSiigo(producto) {
    const contado = producto.codigo && App.inventario.todos().find((p) => p.siigo === producto.codigo);
    const claves = [{ nombre: "Código Siigo", valor: producto.codigo }];
    if (producto.referencia) claves.push({ nombre: "Ref.", valor: producto.referencia });
    claves.push(...unidad(producto));
    if (contado) claves.unshift({ nombre: "Ya contado en", valor: contado.codigo, clase: "nueva" });
    const datos = contado
      ? [{ titulo: "Contado", valor: cantidad(contado.stock) }, ...resta(App.frente.comparar(contado.siigo, contado.stock))]
      : [{ titulo: "En Siigo", valor: cantidad(producto.disponible) }];
    return {
      claves, nombre: producto.nombre || "(sin nombre)", datos: [...datos, ...bodegas(producto), ...precios(contado ? contado.precioCompra : null, producto)],
      nota: contado ? "" : "Aún no lo has contado: Enter para contarlo."
    };
  }

  /** La unidad de Siigo, solo si no es la de siempre: «Se mide en METRO». */
  function unidad(producto) {
    return producto.unidad && !/^unidad(es)?$/i.test(producto.unidad.trim()) ? [{ nombre: "Se mide en", valor: producto.unidad }] : [];
  }

  function resta(r) {
    return [
      { titulo: "En Siigo", signo: "−", valor: cantidad(r.siigo) },
      { titulo: "Diferencia", signo: "=", dif: r.dicho }
    ];
  }

  function bodegas(producto) {
    const copia = App.frente.catalogo();
    if (!copia) return [];
    const lista = copia.bodegas.map((bodega, k) => ({ titulo: bodega.nombre, valor: cantidad(producto.bodegas[k]) }));
    if (lista.length) lista[0].corte = true;
    return lista;
  }

  /**
   * Los precios de venta con ganancia (ver App.precios): calculados desde la compra si se sabe; si no, los de Siigo.
   * Debajo, de dónde sale; si el de Siigo no coincide con el calculado, queda marcado.
   */
  function precios(compra, producto) {
    const copia = App.frente.catalogo();
    const filas = App.precios.deVenta(compra, producto ? producto.precios : [], copia ? copia.listas : []);
    const { iva } = App.ajustes;
    return filas.filter((f) => f.calculado !== null || f.siigo !== null).map((f, k) => {
      const formula = "Compra $" + mostrar(compra) + " × " + mostrar(1 + iva / 100) + " (IVA " + iva + " %) × " + mostrar(1 + f.porcentaje / 100) + " = " + dinero(f.calculado);
      const enSiigo = "«" + f.lista + "» en Siigo: " + dinero(f.siigo);
      const dato = { titulo: "Precio " + f.porcentaje + " %", corte: k === 0 };
      if (f.calculado === null) {
        return { ...dato, valor: dinero(f.siigo), sub: "de Siigo",
          ayuda: enSiigo + ". Escribe la compra para calcularlo: compra × " + mostrar(1 + iva / 100) + " × " + mostrar(1 + f.porcentaje / 100) };
      }
      if (f.siigo === null) return { ...dato, valor: dinero(f.calculado), sub: "calculado", ayuda: formula };
      return { ...dato, valor: dinero(f.calculado), sub: "Siigo " + dinero(f.siigo) + (f.cuadra ? "" : " ≠"), aviso: !f.cuadra,
        ayuda: formula + ". " + enSiigo + (f.cuadra ? "" : ": no coincide, puede estar desactualizado en Siigo") };
    });
  }

  function nota(r, codigo) {
    if (r.tipo === "sin") return "Sin código Siigo: no hay con qué comparar. Búscalo arriba o escribe su código en «Código Siigo».";
    if (r.tipo === "falta") return "El código " + codigo + " no está en la copia de Siigo: revisa el código o actualiza el catálogo.";
    if (r.tipo === "sin-copia") return "Aún no hay copia del catálogo de Siigo en este equipo.";
    return "";
  }

  /* ---------- Dibujo ---------- */

  function dibujar(d) {
    caja.toggleAttribute("data-vacia", Boolean(d.vacia));
    if (d.vacia) {
      caja.replaceChildren(crear("p", { texto: d.vacia }));
      return;
    }
    caja.replaceChildren(
      crear("div", { clase: "ficha-cabeza" },
        crear("p", { clase: "ficha-claves" }, ...d.claves.map(({ nombre, valor, clase }) => crear("span", { clase }, nombre + " ", crear("b", { texto: valor })))),
        crear("h3", { clase: "ficha-nombre", title: d.nombre, texto: d.nombre })),
      crear("div", { clase: "ficha-lado" },
        crear("dl", { clase: "ficha-datos" },
          ...d.datos.map((dato) => crear("div", { clase: [dato.corte && "corte", dato.aviso && "aviso"].filter(Boolean).join(" ") || null, title: dato.ayuda || null },
            crear("dt", {}, ...(dato.signo ? [crear("span", { clase: "signo", texto: dato.signo + " " })] : []), dato.titulo),
            crear("dd", {}, dato.dif ? crear("span", { clase: "dif", "data-tipo": dato.dif.tipo, texto: dato.dif.texto }) : dato.valor,
              ...(dato.sub ? [crear("small", { texto: dato.sub })] : []))))),
        ...(d.nota ? [crear("p", { clase: "ficha-nota", texto: d.nota })] : []))
    );
  }

  function cantidad(numero) { return numero === null || numero === undefined ? "—" : mostrar(numero); }
  function dinero(numero) { return numero === null || numero === undefined ? "—" : "$" + mostrar(numero); }

  App.ficha = { montar, pintar, verSiigo };
})(globalThis.App = globalThis.App || {});
