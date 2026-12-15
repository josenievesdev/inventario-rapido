# Arquitectura

## Qué resuelve

Digitar un conteo físico muy rápido, sin mouse, y que quede en Google Sheets como una tabla limpia para Power BI. No maneja ventas, compras ni facturas.

También trae una copia del catálogo de Siigo a la pestaña «Siigo» y la muestra en la aplicación, en su propia vista (F2). **A Siigo solo se le lee.**

## Decisiones

| Decisión | Por qué |
|---|---|
| HTML, CSS y JavaScript sin instalar nada | Se copia la carpeta a otra laptop y abre con doble clic |
| Scripts normales en archivos separados, no módulos `import` | El navegador bloquea los módulos al abrir con doble clic (probado en Chrome y Edge) |
| Google Sheets es la base de datos; el navegador es una copia de trabajo | Se escribe sin esperar a internet y nada se pierde si falla |
| Se sube por fila terminada, no por letra | En la hoja nunca hay filas a medias |
| Cada producto en su propia clave del navegador | Guardar una fila tarda lo mismo con 10 que con 5.000 |
| Guardado doble: localStorage y, al instante en disco, IndexedDB | El navegador escribe localStorage por tandas: en un apagón se perdía hasta casi un minuto (medido) |
| Cada dato lleva un sello que siempre crece | Al abrir gana la copia más nueva, aunque el reloj del equipo se atrase |
| El script busca las columnas por título | Se pueden mover o agregar columnas en la hoja |
| Si una columna conocida desaparece, el script se detiene | Crear otra vacía partía los datos en dos y dejaba la aplicación sin los que tenía |
| «Inventario» de primera y «Eliminados» solo si hace falta | Antes nacían dos tablas iguales y Google mostraba la vacía: parecía que nada subía |
| Cada respuesta trae el enlace a la pestaña | El botón «Ver hoja» lleva al lugar exacto |
| A Siigo solo sale el token y consultas GET, por una sola puerta (`enviarASiigo`) | Un error podría tocar los más de 7.000 productos: cualquier otra petición se bloquea antes de salir, y una prueba lo comprueba |
| La llave de Siigo vive en las Propiedades del script | No pasa por la aplicación, la hoja ni la URL `/exec`; si Siigo la repite en un error, se tapa |
| La descarga completa se arma en memoria y se escribe de una vez | Si Siigo falla a mitad o cambia mientras se descarga, la pestaña anterior queda entera |
| Unas 60 consultas por minuto, de 4 en 4, con reintentos a los 5, 15 y 30 s | Siigo permite 100 por minuto a toda la empresa y bloquea a quien falla mucho: queda espacio para lo demás |
| Desde la aplicación: una descarga a la vez y una cada 10 minutos | Quien tenga la URL `/exec` no puede gastar el límite de Siigo |
| La aplicación guarda su copia del catálogo en una base aparte (IndexedDB) | Pesa uno o dos megas; al abrir la aplicación o la vista de Siigo solo pregunta si la hoja tiene una más nueva |
| Siigo es otra vista de la zona principal, no filas del inventario | El conteo exige stock contado y va a la pestaña Inventario; 7.000 productos de Siigo ahí mezclarían el catálogo con lo contado |
| Con el dedo y la lista a todo el ancho, el producto de Siigo sube en una hoja aparte | Debajo de la lista se confundía con ella (probado en un celular) y dejaba ver solo dos productos |
| Con el dedo (celular y tablet) se cuenta en una hoja con teclado de números propio | El teclado del sistema tapaba media pantalla y salía solo cada vez que se guardaba; el de números no tapa nada y suma montones (20 + 8 + 3) |
| El modo táctil se decide con `pointer: coarse`, no con el ancho | Una tablet acostada es ancha pero se usa con el dedo; una ventana angosta del computador se sigue usando con el teclado |
| La cámara lee con el `BarcodeDetector` del navegador si trae EAN-13 y Code 128 (Android); si no, con zxing-wasm | iPhone, Windows y Electron no lo traen. El nativo es más rápido y no carga 1,3 MB |
| zxing va en `js/vendor`, con el `.wasm` dentro de un `.js` en base64, y se le entrega ya leído (`wasmBinary`) | Con doble clic (`file://`) el navegador no deja leer un `.wasm` suelto, y sin `wasmBinary` zxing lo busca en un CDN. Así funciona sin internet en el navegador, Electron y Capacitor |
| `js/vendor` no está en `index.html`: `camara.js` lo carga la primera vez que se abre la cámara | Abrir la aplicación no se vuelve más lento |
| Solo se lee lo que está dentro del recuadro (con un margen), reducido a 960 px de ancho | Un código suelto en otra parte de la imagen no se lee, y un celular modesto lee cada cuadro a tiempo |
| Un código sin dígito de control (Code 39, Codabar…) tiene que salir igual en dos cuadros seguidos | Esos formatos no se autocomprueban: un solo cuadro borroso podía dar otro producto |
| Con el dedo, en Conteo, al guardar la hoja la cámara vuelve sola, y el código recién contado no se relee mientras siga enfrente | Se cuenta un estante seguido sin tocar «Escanear» cada vez, y sin contar dos veces el mismo producto |
| Lo leído se busca exacto (`catalogo.porLectura`): código de barras, código o referencia, y el UPC-A también como EAN-13 con un 0 delante | Una lectura no debe abrir un producto parecido. Si varios comparten el código, se muestra la lista |
| Las correcciones a productos de Siigo pasan con la plantilla de Excel de Siigo («modificar productos existentes»), no con la API | La persona revisa el archivo y lo sube; la aplicación sigue sin escribir en Siigo. Escribir por la API (PUT) queda para después, con aprobación |
| La plantilla se lee tal como venga: las columnas se reconocen por su título y solo se tocan las celdas corregidas | No tenemos la plantilla real; así sirve aunque Siigo cambie el orden o agregue columnas |
| El archivo de salida es la misma plantilla con solo las filas corregidas (de a 500), sin fórmulas en esas filas | Siigo recibe hasta 500 por archivo; una fila sin cambios podría reescribir datos que alguien cambió en Siigo |
| El Excel se abre y se arma en el navegador, con `DecompressionStream` y `CompressionStream` | Sin librerías ni internet, y funciona con doble clic |
| Cada corrección guarda cómo estaba el producto en Siigo; si Siigo cambió después, ese dato no se pasa | No se pisa lo que alguien arregló directo en Siigo |
| Con una ventana abierta, el mensaje breve se muestra dentro de ella | Afuera quedaba detrás de su fondo oscuro, y los lectores de pantalla no lo leían |

## Capas

```mermaid
flowchart TD
  P["pantalla: lo que se ve y las teclas"] --> D["datos: inventario en memoria y guardado local"]
  P --> G["google: envío y sincronización"]
  G --> D
  D --> N["nucleo: reglas, sin pantalla ni internet"]
  P --> N
  N --> C["configuracion: columnas y ajustes"]
  G -->|"POST /exec"| S["apps-script/Codigo.gs"]
  S --> H[("Google Sheets")]
  S -->|"token y GET, solo lectura"| SI["API de Siigo"]
  H --> B["Power BI"]
```

```
inventario-rapido/
├─ index.html              solo estructura
├─ css/
│  ├─ base.css             colores, letra, botones
│  ├─ estructura.css       panel lateral y zona de trabajo
│  ├─ tabla.css            fila nueva, filas guardadas y sugerencias de Siigo
│  ├─ ficha.css            la ficha del producto, debajo de la tabla
│  ├─ avisos.css           mensajes, globo de error y avisos
│  ├─ dialogos.css         ventanas
│  ├─ siigo.css            vista de Siigo (F2)
│  ├─ correccion.css       corregir productos y pasarlos a Siigo
│  ├─ movil.css            celular y tableta parada: barra de abajo, filtros con nombre, tarjetas
│  ├─ tactil.css           con el dedo: hoja de conteo, teclado de números y menú «Más»
│  └─ camara.css           el botón «Escanear» y la cámara con su recuadro
├─ js/
│  ├─ configuracion/
│  │  ├─ columnas.js       las casillas, en orden
│  │  └─ ajustes.js        tiempos y opciones
│  ├─ nucleo/
│  │  ├─ numeros.js        1.500 y 12,5
│  │  ├─ textos.js         limpiar y comparar
│  │  ├─ productos.js      código y validación
│  │  ├─ consultas.js      buscar, filtrar, resumir
│  │  ├─ fusion.js         juntar lo de aquí con lo de la hoja
│  │  ├─ csv.js            respaldo
│  │  ├─ catalogo.js       catálogo de Siigo: armarlo, buscar y las diferencias con lo contado
│  │  ├─ precios.js        precios de venta: compra × IVA × ganancia
│  │  ├─ cuenta.js         el teclado de números de la hoja de conteo (20 + 8 + 3)
│  │  ├─ lecturas.js       qué códigos de la cámara valen: dígito de control, dos cuadros y no repetir
│  │  ├─ revision.js       qué conviene arreglar en Siigo: repetidos, nombres, referencias, negativos…
│  │  ├─ correcciones.js   correcciones a productos de Siigo: limpiar, validar, qué falta pasar
│  │  ├─ zip.js            abrir y armar archivos .zip (un .xlsx es un zip)
│  │  ├─ xlsx.js           leer una hoja de Excel y cambiar celdas sin tocar lo demás
│  │  ├─ plantilla.js      la plantilla de Siigo para modificar productos: reconocerla y llenarla
│  │  └─ eventos.js        avisos entre módulos
│  ├─ datos/
│  │  ├─ almacen.js        guardado en el navegador y unión de las dos copias
│  │  ├─ respaldo.js       segunda copia, a prueba de apagones
│  │  ├─ inventario.js     único lugar que cambia productos
│  │  ├─ copia-siigo.js    la copia del catálogo de Siigo en este equipo
│  │  └─ cambios-siigo.js  las correcciones guardadas en este equipo
│  ├─ google/
│  │  ├─ conexion.js       una petición a Apps Script
│  │  ├─ sincronizador.js  cuándo subir, leer y reintentar
│  │  └─ siigo.js          traer el catálogo de la hoja y pedir que se actualice
│  ├─ pantalla/
│  │  ├─ captura.js        la fila nueva
│  │  ├─ tabla.js          las filas guardadas
│  │  ├─ frente.js         columnas En Siigo y Diferencia (contado − Siigo)
│  │  ├─ sugerencias.js    buscar en Siigo para contar: arriba y en la casilla Producto
│  │  ├─ ficha.js          ficha del producto en que está el cursor
│  │  ├─ tactil.js         ¿se usa con el dedo? marca <html data-tactil>
│  │  ├─ hoja-conteo.js    contar con el dedo: el producto completo y un teclado de números
│  │  ├─ navegacion.js     barra de abajo y menú «Más» del celular
│  │  ├─ teclado.js        Enter, Tab, flechas y atajos
│  │  ├─ celdas.js         las casillas
│  │  ├─ filtros.js        filtros del panel (todos, con stock, en cero)
│  │  ├─ encabezado.js     cifras, estado de Google y avisos
│  │  ├─ mensajes.js       mensajes, globo de error y sonido
│  │  ├─ dialogos.js       borrar, conexión y atajos
│  │  ├─ vistas.js         qué muestra la zona principal: el conteo o Siigo
│  │  ├─ siigo.js          vista de Siigo: todo el catálogo, buscar y ver un producto (al lado o, con el dedo, en una hoja)
│  │  ├─ camara.js         escanear con la cámara: encenderla, leer el recuadro y llevar al producto
│  │  ├─ descarga.js       CSV de respaldo, CSV de diferencias para el contador y la plantilla llena
│  │  ├─ revision.js       ventana «Revisar datos»: lo que conviene arreglar en Siigo, con ejemplos y su lista
│  │  ├─ correccion.js     ventana «Corregir productos»: tarjetas, guardar y el lector de barras
│  │  ├─ plantilla.js      ventana «Pasar a Siigo»: elegir la plantilla y bajarla llena
│  │  └─ dom.js            crear y buscar elementos
│  ├─ vendor/              zxing-wasm 3.1.9 sin cambios, su .wasm en base64 y LICENCIAS.txt (MIT y Apache-2.0)
│  └─ inicio.js            une todo
├─ apps-script/Codigo.gs   lo único que se pega en Google
├─ pruebas/                node --test (con una hoja y un Siigo simulados)
└─ docs/
```

## La tabla en Google Sheets

| Columna | Tipo | Nota |
|---|---|---|
| Código | texto | 0000, 0001… no se reutiliza |
| Producto | texto | obligatorio |
| Código Siigo | texto | con qué producto de Siigo se compara; une con la pestaña Siigo |
| SKU | texto | conserva los ceros; no se repite en la aplicación |
| Precio compra | número | vacío si no se sabe |
| Precio venta | número | vacío si no se sabe |
| Stock contado | número | obligatorio, puede ser 0; acepta decimales (metros de cable) |
| Fecha registro | fecha y hora | |
| Última actualización | fecha y hora | |
| ID | texto | identifica la fila; queda oculta |

## La pestaña Siigo

Copia del catálogo, solo para consultar: se reemplaza completa en cada actualización. Un producto por fila, ordenado por código.

| Columna | Tipo | De Siigo |
|---|---|---|
| Código | texto | `code` |
| Producto | texto | `name` |
| Referencia | texto | `reference`: el código que trae la caja |
| Código de barras | texto | `additional_fields.barcode` |
| Grupo | texto | `account_group.name` |
| Tipo | texto | `type`: Producto, Servicio o Bien de consumo |
| Unidad | texto | `unit_label` |
| Activo / Controla inventario | Sí o No | `active` / `stock_control` |
| Disponible | número | `available_quantity` |
| Bodega … | número | una columna por bodega (`warehouses`); vacía si Siigo no la trae para ese producto |
| Precio de venta 1, 2… | número | una columna por lista de precios; «(USD)» si no es en pesos |
| Precio incluye IVA | Sí o No | `tax_included` |
| Impuestos | texto | `taxes[].name` |
| Marca / Modelo | texto | `additional_fields.brand` / `model` |
| Creado / Última modificación | fecha y hora | `metadata.created` / `last_updated` |
| ID Siigo | texto | `id` |

Una bodega o lista nueva en Siigo aparece como columna nueva en la siguiente actualización. Lo que se escriba a mano en esta pestaña se pierde al actualizar. Si ya había una pestaña «Siigo» con otros datos, el script no la toca y pide cambiarle el nombre.

## Cómo se actualiza Siigo

1. Lo pide el menú de la hoja (**Siigo → Actualizar ahora**), un activador diario o el botón de la aplicación.
2. El script pide el token (se guarda hasta 6 horas), las bodegas y las páginas de 100 productos. Si Siigo pide ir más despacio o falla un momento, espera y reintenta.
3. Si al final no llegaron todos los productos que Siigo dijo, o pasan 4 minutos, se detiene sin escribir nada.
4. Con todo en memoria, toma el candado de la hoja (el mismo de los guardados) y escribe la pestaña de una vez.
5. La aplicación pide la pestaña con la fecha de su copia: si es la misma, la respuesta es corta; si no, llega el catálogo completo y se guarda en el equipo.

## Cómo se sincroniza

1. Al guardar una fila queda `pendiente` y 0,3 segundos después se envía. Si llegan más, van juntas.
2. El script la ubica por **ID**: si existe, escribe solo las casillas que cambiaron; si no, la agrega al final. Repetir un envío no duplica.
3. Si el código ya es de otro producto (otro equipo sin internet), el script asigna el siguiente y la aplicación avisa.
4. Solo se marca ✓ cuando Google lo confirma. Si falla, se reintenta a los 5, 15, 30 y 60 segundos.
5. La hoja se lee al abrir, con `Ctrl+S` y al volver a la ventana después de 2 minutos.

| Pasa esto | Se hace esto |
|---|---|
| Cambió en la hoja y aquí no | Se toma lo de la hoja |
| Cambiaron casillas distintas en los dos lados | Se conservan las dos |
| Cambió la misma casilla en los dos lados | Gana la aplicación |
| Se escribió una fila a mano en la hoja | Recibe código, ID y fecha |
| Se copió y pegó una fila en la hoja | La copia se vuelve otro producto |
| Se borró una fila a mano en la hoja | Se pregunta: subir de nuevo o quitar |
| Se borró en la aplicación | Pasa a la pestaña Eliminados, que se crea con el primer borrado |
| Hay algo mal escrito en la hoja | Se avisa la fila y el motivo; se puede poner lo de aquí con un botón |
| Llegan vacíos 3 o más datos de una columna (o toda) y aquí están | Se pregunta: restaurarlos o aceptarlo |
| Se vació el código de una fila | No se inventa otro: la aplicación devuelve el que tenía |
| Se borró o renombró una columna de la aplicación | Se detiene y dice cuál; al devolverla sigue |

## Diseño

- **Color:** berenjena (`--marca`) para la estructura, pistacho (`--pistacho`) solo para señalar dónde se está. Verde, ámbar y vino se reservan para estados. Todos los pares cumplen contraste AA.
- **Letra:** Segoe UI para leer; Bahnschrift (tipo DIN, incluida en Windows) para cifras, códigos y títulos.
- **Texto mínimo:** los estados son iconos con su nombre al pasar el mouse; los errores salen en la casilla.
- **Sin desplazamiento de página:** solo se mueve la lista. En pantallas bajas el panel se aprieta; bajo 1180 px se angosta, con el nombre debajo de cada ícono, y bajo 940 px pasa a la barra de abajo (Conteo · Siigo · Más).
- **Con el dedo:** nada abre solo el teclado del sistema. Tocar un producto (en el buscador o en la lista) abre la hoja de conteo, con teclas grandes. Con un lector de códigos de barras, lo leído cae en el buscador sin abrir el teclado y, si el código es exacto, abre la hoja de una vez.
- **La cámara:** el video llena la pantalla y afuera del recuadro se oscurece. El recuadro se achica a lo que dejan libre la cabecera y el pie, así un aviso abajo nunca lo tapa; con el celular acostado, el aviso va al lado. Leer da bip, vibración, un destello y ✓.

Los colores están al inicio de `css/base.css`.

### La cámara empaquetada

| Dónde | Qué necesita |
|---|---|
| Navegador | `https` o `file://`: si no, `getUserMedia` no existe y la aplicación lo explica |
| Electron (Windows) | Nada: sin `setPermissionRequestHandler`, Electron presta la cámara. Si algún día se agrega uno, debe dejar pasar `media`; si se agrega una CSP, necesita `'wasm-unsafe-eval'` para zxing |
| Android (Capacitor) | `<uses-permission android:name="android.permission.CAMERA" />` y `<uses-feature android:name="android.hardware.camera" android:required="false" />` en el manifiesto. Capacitor pide el permiso al abrir la cámara. **Todavía no están** |
| iOS (Capacitor, desde una Mac) | `NSCameraUsageDescription` en `Info.plist` |

`electron/copiar-web.js` copia `js` completa, así que `js/vendor` viaja en los dos paquetes.

## Agregar una columna

Ejemplo: categoría.

1. En `js/configuracion/columnas.js`: `{ clave: "categoria", titulo: "Categoría", tipo: "texto", maximo: 60 }`, en la posición donde quieras escribirla.
2. En `COLUMNAS` de `apps-script/Codigo.gs`: la misma `clave`, `titulo`, `tipo` y `maximo`.
3. En Apps Script pega el archivo y publica una **nueva versión**. La columna se crea sola en la hoja.

`node --test` avisa si los dos lados no coinciden. Si olvidas el paso 3, la aplicación lo dice y no pierde lo escrito.

Si en la hoja ya tienes una columna con ese título, se usa esa.
