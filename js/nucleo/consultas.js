/* Buscar, filtrar, ordenar y resumir la lista de productos. */
(function (App) {
  "use strict";

  // Un producto nunca se modifica: se reemplaza. Por eso se puede guardar su índice.
  const indices = new WeakMap();

  function indice(producto) {
    let datos = indices.get(producto);
    if (!datos) {
      const { comparable } = App.textos;
      datos = {
        todo: comparable([producto.codigo, producto.siigo, producto.nombre, producto.sku].join(" ")),
        numero: App.productos.numeroDeCodigo(producto.codigo)
      };
      indices.set(producto, datos);
    }
    return datos;
  }

  const FILTROS = {
    todos: () => true,
    conStock: (producto) => producto.stock > 0,
    sinStock: (producto) => producto.stock === 0
  };

  /** Todas las palabras buscadas deben aparecer en algún código, el nombre o el SKU. */
  function filtrar(lista, { texto, filtro }) {
    const palabras = App.textos.comparable(texto).split(" ").filter(Boolean);
    const cumple = FILTROS[filtro] || FILTROS.todos;
    return lista.filter((producto) => cumple(producto) && palabras.every((palabra) => indice(producto).todo.includes(palabra)));
  }

  /** Lo más reciente primero: queda justo debajo de la fila de captura. */
  function ordenar(lista) {
    return lista.sort((a, b) => indice(b).numero - indice(a).numero || b.codigo.localeCompare(a.codigo));
  }

  function resumir(lista) {
    const resumen = { productos: lista.length, unidades: 0, valor: 0, sinStock: 0, conStock: 0, sinPrecio: 0 };
    lista.forEach((producto) => {
      resumen.unidades += producto.stock;
      if (producto.stock === 0) { resumen.sinStock += 1; return; }
      resumen.conStock += 1;
      if (producto.precioCompra === null) resumen.sinPrecio += 1;
      else resumen.valor += producto.stock * producto.precioCompra;
    });
    return resumen;
  }

  App.consultas = { filtrar, ordenar, resumir };
})(globalThis.App = globalThis.App || {});
