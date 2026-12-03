/*
 * Imita lo necesario de la API de Siigo para probar apps-script/Codigo.gs sin internet y sin la llave real.
 * Responde como la de verdad (documentación y la prueba con la llave real, diciembre de 2026):
 * - POST /auth con { username, access_key } y la cabecera Partner-Id → { access_token, expires_in: 86400 }.
 * - Cada consulta lleva Authorization: Bearer <token> y Partner-Id.
 * - /v1/products entrega páginas de hasta 100, con pagination.total_results y results, lo más nuevo primero.
 * - Los errores vienen como { Status, Errors: [{ Code, Message }] }.
 * Anota cada petición para comprobar que solo se lee.
 */
const USUARIO = "api@empresa.com";
const LLAVE = "llave-secreta-de-prueba-7f3a9c";
const PARTNER = "MCPClaude";

const BODEGAS = [
  { id: 9, name: "CR 9", active: true, has_movements: true },
  { id: 10, name: "CR 11", active: true, has_movements: true }
];

/** Un producto como los que entrega Siigo. n cambia el código, el nombre y las cantidades. */
function productoSiigo(n, datos = {}) {
  const cantidad = n % 7;
  return {
    id: "00000000-0000-4000-8000-" + String(n).padStart(12, "0"),
    code: String(100000 + n).padStart(7, "0"),
    name: "PRODUCTO DE PRUEBA " + n,
    account_group: { id: 1622, name: "12. Varios" },
    type: "Product",
    stock_control: true,
    active: true,
    tax_classification: "Taxed",
    tax_included: true,
    taxes: [{ id: 2677, name: "IVA 19%", type: "IVA", percentage: 19 }],
    variants: [],
    unit: { code: "94", name: "unidad" },
    unit_label: "UNIDAD",
    reference: "REF" + n,
    description: "",
    additional_fields: { barcode: "", brand: "", tariff: "", model: "" },
    available_quantity: cantidad,
    warehouses: cantidad ? [{ id: 9, name: "CR 9", quantity: cantidad }] : [],
    batches: [],
    metadata: { created: "2026-11-01T10:00:00.000Z", last_updated: "2026-11-20T15:30:00.000Z" },
    prices: [{
      currency_code: "COP",
      price_list: [{ position: 1, name: "Precio de venta 1", value: 1000 + n }, { position: 2, name: "Precio de venta 2", value: 900 + n }]
    }],
    ...datos
  };
}

/** Como los de la prueba real: uno sin bodegas ni precios, y dos con referencia de caja. */
function productosReales() {
  return [
    productoSiigo(901544, {
      code: "0101544", name: "MALLA ESLABONADA", unit_label: "ROLLO", reference: "", available_quantity: 0, warehouses: [],
      prices: undefined, metadata: { created: "2026-12-01T10:48:07.773Z" }
    }),
    productoSiigo(901543, {
      code: "0101543", name: "TOMA DOBLE GFCI 15A", reference: "ETI138", available_quantity: 10,
      account_group: { id: 1600, name: "5. Tomas e interruptores" },
      warehouses: [{ id: 9, name: "CR 9", quantity: 10 }],
      prices: [{ currency_code: "COP", price_list: [{ position: 1, name: "Precio de venta 1", value: 60000 }, { position: 2, name: "Precio de venta 2", value: 55000 }] }]
    }),
    productoSiigo(901542, {
      code: "0101542", name: "INTERRUPTOR DOBLE", reference: "ETI113", available_quantity: 23.5,
      warehouses: [{ id: 9, name: "CR 9", quantity: 20 }, { id: 10, name: "CR 11", quantity: 3.5 }],
      prices: [{ currency_code: "COP", price_list: [{ position: 1, name: "Precio de venta 1", value: 11500 }, { position: 2, name: "Precio de venta 2", value: 10500 }] }],
      additional_fields: { barcode: "7701234567890", brand: "Leviton", tariff: "", model: "X-2" }
    })
  ];
}

function respuesta(codigo, datos) {
  const texto = typeof datos === "string" ? datos : JSON.stringify(datos);
  return { getResponseCode: () => codigo, getContentText: () => texto, getHeaders: () => ({ "Content-Type": "application/json" }) };
}

function error(codigo, clave, mensaje) {
  return respuesta(codigo, { Status: codigo, Errors: [{ Code: clave, Message: mensaje, Params: [], Detail: mensaje }] });
}

/**
 * productos: los de la empresa, lo más nuevo primero. latencia: milisegundos que tarda cada tanda.
 * fallar(dónde, código, veces): responde ese error las próximas veces que la URL contenga «dónde».
 * alPedir(petición): para cambiar los productos a mitad de una descarga.
 */
function crearSiigo({ productos = productosReales(), bodegas = BODEGAS, latencia = 1500 } = {}) {
  const tokens = new Set();
  let siguienteToken = 1;

  const siigo = {
    productos,
    bodegas,
    latencia,
    peticiones: [],
    fallas: [],
    alPedir: null,

    fallar(donde, codigo, veces = 1) { siigo.fallas.push({ donde, codigo, veces }); },
    vencerTokens() { tokens.clear(); },
    contar: (filtro = () => true) => siigo.peticiones.filter(filtro).length,

    responder(solicitud, cuando) {
      const metodo = String(solicitud.method || "get").toUpperCase();
      const url = new URL(solicitud.url);
      const cabeceras = { ...(solicitud.headers || {}) };
      const peticion = {
        metodo, url: solicitud.url, ruta: url.pathname, parametros: Object.fromEntries(url.searchParams), cabeceras,
        cuerpo: solicitud.payload, contentType: solicitud.contentType, muteHttpExceptions: solicitud.muteHttpExceptions,
        followRedirects: solicitud.followRedirects, cuando
      };
      siigo.peticiones.push(peticion);
      if (siigo.alPedir) siigo.alPedir(peticion);

      if (url.origin !== "https://api.siigo.com") throw new Error("Exception: Address unavailable: " + url.origin);
      const falla = siigo.fallas.find((f) => f.veces > 0 && solicitud.url.includes(f.donde));
      if (falla) {
        falla.veces -= 1;
        // Sin conexión, Google no entrega un código: UrlFetchApp lanza una excepción para toda la tanda.
        if (falla.codigo === 0) throw new Error("Exception: Timeout: " + solicitud.url);
        return error(falla.codigo, "simulated", "Falla simulada " + falla.codigo);
      }
      if (!/^[A-Za-z0-9]{3,100}$/.test(cabeceras["Partner-Id"] || "") || cabeceras["Partner-Id"] !== PARTNER) {
        return error(400, "invalid_partner_id", "The Partner-Id header is not valid");
      }

      if (url.pathname === "/auth") {
        if (metodo !== "POST") return error(405, "method_not_allowed", "Use POST");
        if (solicitud.contentType !== "application/json") return error(415, "invalid_content_type", "Use application/json");
        let datos = {};
        try { datos = JSON.parse(solicitud.payload); } catch (e) { return error(400, "invalid_json", "Body must be JSON"); }
        // Peor caso: que Siigo repita en el mensaje la llave que recibió. El script no debe mostrarla.
        if (datos.username !== USUARIO || datos.access_key !== LLAVE) return error(401, "invalid_credentials", "The access key " + datos.access_key + " is not valid");
        const token = "token-" + siguienteToken++;
        tokens.add(token);
        return respuesta(200, { access_token: token, expires_in: 86400, token_type: "Bearer", scope: "SiigoAPI" });
      }

      if (metodo !== "GET") return error(405, "method_not_allowed", "Not allowed");
      const autorizacion = cabeceras.Authorization || "";
      if (!autorizacion.startsWith("Bearer ") || !tokens.has(autorizacion.slice(7))) return error(401, "invalid_token", "The token is not valid or expired");

      if (url.pathname === "/v1/warehouses") return respuesta(200, siigo.bodegas);
      if (url.pathname === "/v1/products") {
        const pagina = Number(url.searchParams.get("page") || 1);
        const tamano = Number(url.searchParams.get("page_size") || 25);
        if (!(tamano >= 1 && tamano <= 100) || !(pagina >= 1)) return error(400, "invalid_page_size", "page_size must be between 1 and 100");
        const desde = (pagina - 1) * tamano;
        return respuesta(200, {
          pagination: { page: pagina, page_size: tamano, total_results: siigo.productos.length },
          results: siigo.productos.slice(desde, desde + tamano),
          _links: { self: { href: solicitud.url } }
        });
      }
      return error(404, "not_found", "Not found");
    }
  };
  return siigo;
}

module.exports = { crearSiigo, productoSiigo, productosReales, USUARIO, LLAVE, PARTNER, BODEGAS };
