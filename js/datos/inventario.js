/*
 * El inventario en memoria. Es el único lugar que cambia productos:
 * primero guarda en el navegador y después avisa a la pantalla.
 */
(function (App) {
  "use strict";

  const emisor = App.crearEmisor();
  const productos = new Map();
  let porBorrar = [];
  let mayor = -1; // número de código más alto visto

  /* ---------- Carga ---------- */

  function iniciar() {
    cargar();
    App.almacen.alCambiarFuera(() => { cargar(); emisor.emitir(); });
  }

  function cargar() {
    productos.clear();
    mayor = -1;
    // El navegador los entrega en desorden; en la hoja deben quedar por código.
    App.consultas.ordenar(App.almacen.cargarProductos()
      .filter((producto) => typeof producto.id === "string" && typeof producto.codigo === "string")
      .map(completar)).reverse().forEach(recordar);
    porBorrar = App.almacen.leer("porBorrar", []);
  }

  /** Rellena lo que falte, por ejemplo cuando se agrega una columna nueva. */
  function completar(producto) {
    const completo = { registrado: "", actualizado: "", version: 1, estado: "pendiente", cambios: null, motivo: "", ...producto };
    App.columnas.forEach(({ clave, tipo }) => { completo[clave] = completo[clave] ?? (tipo === "texto" ? "" : null); });
    return completo;
  }

  function recordar(producto) {
    productos.set(producto.id, producto);
    mayor = Math.max(mayor, App.productos.numeroDeCodigo(producto.codigo));
  }

  function guardar(producto) {
    App.almacen.guardarProducto(producto); // si no hay espacio, falla aquí y nada cambia
    recordar(producto);
  }

  function olvidar(id) {
    App.almacen.quitarProducto(id);
    productos.delete(id);
  }

  /* ---------- Consultas ---------- */

  function todos() { return [...productos.values()]; }
  function obtener(id) { return productos.get(id); }

  function buscarRepetido(columna, valor, exceptoId) {
    const buscado = App.textos.comparable(valor);
    if (!buscado) return undefined;
    for (const producto of productos.values()) {
      if (producto.id !== exceptoId && App.textos.comparable(producto[columna.clave]) === buscado) return producto;
    }
    return undefined;
  }

  /** Los códigos no se reutilizan, aunque se borre el último producto. */
  function siguienteNumero() {
    return Math.max(App.almacen.leer("siguiente", 0), mayor + 1);
  }

  function siguienteCodigo() { return App.productos.formatoCodigo(siguienteNumero()); }

  function reciente() { return App.consultas.ordenar(todos())[0]; }

  /* ---------- Cambios de la persona ---------- */

  function nuevoId() {
    if (globalThis.crypto && crypto.randomUUID) return crypto.randomUUID();
    return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12);
  }

  function agregar(valores) {
    const ahora = new Date().toISOString();
    const numero = siguienteNumero();
    const producto = completar({
      ...valores, id: nuevoId(), codigo: App.productos.formatoCodigo(numero), registrado: ahora, actualizado: ahora
    });
    guardar(producto);
    App.almacen.escribir("siguiente", numero + 1);
    emisor.emitir();
    return producto;
  }

  function cambiar(id, clave, valor) {
    const actual = productos.get(id);
    const filaCompleta = actual.cambios === null || actual.estado === "ausente";
    guardar({
      ...actual, [clave]: valor, actualizado: new Date().toISOString(), version: actual.version + 1,
      estado: "pendiente", motivo: "", cambios: filaCompleta ? null : [...new Set([...actual.cambios, clave])]
    });
    emisor.emitir();
  }

  function borrar(id) {
    const lista = [...porBorrar, id];
    App.almacen.escribir("porBorrar", lista);
    porBorrar = lista;
    olvidar(id);
    emisor.emitir();
  }

  /* ---------- Sincronización ---------- */

  function pendientes({ limite, conErrores, sinContar }) {
    const lista = [];
    for (const producto of productos.values()) {
      const toca = producto.estado === "pendiente" || (conErrores && producto.estado === "error");
      if (toca && !sinContar.has(producto.id + "/" + producto.version)) lista.push(producto);
      if (lista.length === limite) break;
    }
    return lista;
  }

  function borradosPendientes(limite) { return porBorrar.slice(0, limite); }

  function contar() {
    const cuenta = { porSubir: porBorrar.length, errores: 0, ausentes: 0 };
    productos.forEach(({ estado }) => {
      if (estado === "pendiente") cuenta.porSubir += 1;
      else if (estado === "error") cuenta.errores += 1;
      else if (estado === "ausente") cuenta.ausentes += 1;
    });
    return cuenta;
  }

  function reservarHasta(numero) {
    if (Number.isInteger(numero) && numero > siguienteNumero()) App.almacen.escribir("siguiente", numero);
  }

  /** Aplica la respuesta de Google a un envío. Devuelve textos para avisar. */
  function aplicarSubida(enviados, borradosEnviados, respuesta) {
    const avisos = [];
    const resultados = new Map(respuesta.resultados.map((resultado) => [resultado.id, resultado]));
    enviados.forEach((enviado) => {
      const resultado = resultados.get(enviado.id) || { ok: false, error: "Google no confirmó esta fila." };
      const actual = productos.get(enviado.id);
      if (!actual) return;
      const salida = App.fusion.trasSubir(actual, enviado, resultado);
      if (salida.quitar) {
        olvidar(actual.id);
        avisos.push("Borrado en otro equipo: " + actual.codigo + " · " + actual.nombre);
        return;
      }
      if (salida.producto.codigo !== actual.codigo) {
        avisos.push(actual.nombre + ": código " + actual.codigo + " → " + salida.producto.codigo);
      }
      guardar(salida.producto);
    });
    const restantes = porBorrar.filter((id) => !(borradosEnviados.includes(id) && resultados.has(id) && resultados.get(id).ok));
    if (restantes.length !== porBorrar.length) {
      App.almacen.escribir("porBorrar", restantes);
      porBorrar = restantes;
    }
    reservarHasta(respuesta.siguiente);
    emisor.emitir();
    return avisos;
  }

  /** Junta lo que hay en la hoja con lo que hay aquí. Devuelve lo que llegó vacío y conviene preguntar. */
  function aplicarLectura(lectura) {
    const { poner, quitar, vaciadas } = App.fusion.trasLeer(productos, lectura, new Set(porBorrar));
    quitar.forEach(olvidar);
    poner.forEach(guardar);
    reservarHasta(lectura.siguiente);
    if (poner.length || quitar.length) emisor.emitir();
    return vaciadas;
  }

  /** "subir" devuelve a la hoja los datos de aquí; "vaciar" acepta que ya no están. */
  function resolverVaciadas(decision, vaciadas) {
    const porProducto = new Map();
    vaciadas.forEach(({ clave, ids }) => ids.forEach((id) => porProducto.set(id, [...(porProducto.get(id) || []), clave])));
    porProducto.forEach((claves, id) => {
      const producto = productos.get(id);
      if (!producto || producto.estado === "ausente") return;
      const conDato = claves.filter((clave) => !App.productos.estaVacia(producto[clave]) && !App.fusion.esPropia(producto, clave));
      if (!conDato.length) return;
      if (decision === "subir") { marcarCambios(producto, conDato); return; }
      const vacio = { ...producto };
      App.columnas.filter(({ clave }) => conDato.includes(clave)).forEach(({ clave, tipo }) => { vacio[clave] = tipo === "texto" ? "" : null; });
      guardar(vacio);
    });
    emisor.emitir();
  }

  /** Vuelve a escribir en la hoja las filas completas de estos productos. */
  function reenviar(ids) {
    ids.filter((id) => productos.has(id)).forEach((id) => marcarCambios(productos.get(id), null));
    emisor.emitir();
  }

  function marcarCambios(producto, claves) {
    const filaCompleta = claves === null || producto.cambios === null;
    guardar({
      ...producto, estado: "pendiente", motivo: "", version: producto.version + 1,
      cambios: filaCompleta ? null : [...new Set([...producto.cambios, ...claves])]
    });
  }

  /** "subir" los vuelve a enviar a la hoja; "quitar" los saca de este equipo. */
  function resolverAusentes(decision) {
    todos().filter((producto) => producto.estado === "ausente").forEach((producto) => {
      if (decision === "subir") guardar({ ...producto, estado: "pendiente", cambios: null, version: producto.version + 1 });
      else olvidar(producto.id);
    });
    emisor.emitir();
  }

  App.inventario = {
    iniciar, todos, obtener, buscarRepetido, siguienteCodigo, reciente,
    agregar, cambiar, borrar,
    pendientes, borradosPendientes, contar, aplicarSubida, aplicarLectura, resolverAusentes, resolverVaciadas, reenviar,
    alCambiar: emisor.escuchar
  };
})(globalThis.App = globalThis.App || {});
