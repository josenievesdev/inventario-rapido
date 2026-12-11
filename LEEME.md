# Inventario rápido

Tabla para registrar un conteo físico escribiendo **solo con el teclado**. Cada fila se guarda en el equipo y sube sola a Google Sheets, lista para Power BI.

## Abrir

Doble clic en `index.html` (Chrome o Edge). No se instala nada y funciona sin internet.

## Teclas

| Tecla | Qué hace |
|---|---|
| `Enter` o `Tab` | Siguiente casilla. En la última, guarda la fila y empieza otra |
| `Shift+Enter` o `Shift+Tab` | Casilla anterior |
| `↑` `↓` | Misma columna en otra fila (para corregir o contar hacia abajo) |
| `←` `→` | Casilla vecina |
| `Ctrl+Enter` | Guarda la fila sin pasar por las demás casillas |
| `Ctrl+D` | Repite el dato del último producto |
| `Ctrl+Supr` | Borra la fila (pide confirmar) |
| `Ctrl+F` | Va al buscador de arriba: busca en el catálogo de Siigo el producto que vas a contar (ver «Contar contra Siigo») |
| `F2` | Pasa al catálogo de Siigo y vuelve al conteo (ver «Siigo») |
| `Alt+1` `Alt+2` `Alt+3` | Todos, con stock, stock cero |
| `Ctrl+S` | Sincroniza ya |
| `F1` | Muestra los atajos |
| `Esc` | Deshace la casilla o vuelve al buscador. Dos veces: vacía la fila nueva |

- Obligatorios: **Producto** y **Contado** (puede ser 0 y acepta decimales: `28,5` metros de cable). El código 0000, 0001… sale solo.
- `1.500` es mil quinientos; `12,5` es doce y medio. Un precio vacío queda vacío, no en cero.
- Si algo está mal suena un pitido y sale un globo en esa casilla. Para quitar el sonido: `sonidoDeError: false` en `js/configuracion/ajustes.js`.
- Puedes pegar una fila copiada de Excel: cada dato cae en su casilla.

## Conectar con Google Sheets (una sola vez)

En la aplicación pulsa **Conectar**; allí están los mismos pasos.

1. Abre tu hoja y entra a **Extensiones → Apps Script**.
2. Borra lo que haya, pega todo `apps-script/Codigo.gs` y guarda.
3. Elige la función **instalar**, pulsa **Ejecutar** y acepta los permisos. Si Google avisa que no verificó la app: **Configuración avanzada → Ir a…** (es tu propio script).
4. **Implementar → Nueva implementación → Aplicación web**. Ejecutar como **Yo**; acceso **Cualquier usuario** o **Cualquier persona** (no «con cuenta de Google»).
5. Copia la URL que termina en `/exec` y pégala en la aplicación. La del editor, que termina en `/edit`, no sirve.

**Esa URL es como una llave:** quien la tenga puede ver y cambiar tu inventario. No la compartas ni la subas a internet.

### ¿Dónde veo mis productos?

En la pestaña **Inventario** de tu hoja (las pestañas están abajo). La «Hoja 1» que crea Google queda vacía: puedes borrarla. En la aplicación, **Ver hoja** (panel izquierdo) abre justo esa pestaña.

¿El script no está dentro de la hoja? Escribe en `ID_HOJA` el enlace o el ID: lo que va entre `/d/` y `/edit` en la dirección de la hoja.

### Actualizar el script

1. Pega el `apps-script/Codigo.gs` nuevo en lugar del anterior y guarda.
2. Ejecuta **instalar** otra vez. No borra tus datos: ordena la hoja y deja Inventario de primera.
3. **Implementar → Gestionar implementaciones**, elige la que usas, lápiz, **Nueva versión**, **Implementar**. La URL no cambia. (Si haces una «Nueva implementación», la URL sí cambia: pégala en la aplicación.)

### Comprobar que funciona

1. Abre la URL `/exec` en el navegador: debe decir `"ok":true` y el nombre de tu hoja.
2. Escribe un producto: en segundos aparece en la pestaña **Inventario** y la fila queda con un ✓.
3. Cambia su stock en la aplicación: se actualiza la misma fila, no se duplica.
4. Cambia algo en la hoja y pulsa `Ctrl+S`: llega a la aplicación.

## Siigo (solo lectura)

Con **Siigo** en el panel (o `F2`), la pantalla principal muestra todo el catálogo de Siigo en lugar de tu conteo: buscas cualquier producto por **nombre, código, referencia de la caja o código de barras**, y ves sus existencias por bodega y sus precios. Es una copia del catálogo que queda en la pestaña **Siigo** de tu hoja; arriba dice de cuándo es, y el panel dice cuántos productos tiene. Para volver al conteo: **Productos** en el panel, `F2` o `Esc`.

El conteo y el catálogo no se mezclan: lo que cuentas sigue yendo a la pestaña **Inventario**, y el catálogo a la pestaña **Siigo**.

**Nunca escribe en Siigo.** El script solo pide el token y hace consultas; cualquier otra petición la bloquea antes de salir. La pestaña Inventario no se toca, y puedes seguir contando mientras descarga.

### Conectar (una sola vez)

1. Pega el `apps-script/Codigo.gs` nuevo, como en «Actualizar el script» (pasos 1 y 2; la publicación va al final).
2. En Apps Script: **Configuración del proyecto** (el engranaje) → **Propiedades del script** → **Agregar propiedad del script**. Agrega estas tres y pulsa **Guardar**:

   | Propiedad | Valor |
   |---|---|
   | `SIIGO_USUARIO` | el usuario de la API (el correo) |
   | `SIIGO_ACCESS_KEY` | la Access Key |
   | `SIIGO_PARTNER_ID` | `MCPClaude`, el Partner-ID de tu aplicación en Siigo |

   La llave va **solo ahí**: nunca en el código, en la hoja, en la aplicación ni en un chat.
3. Vuelve al editor, elige la función **probarSiigo** y pulsa **Ejecutar**. Google pide un permiso nuevo («conectarse a un servicio externo»): acéptalo, igual que al instalar (**Configuración avanzada → Ir a…** si avisa que no verificó la app). En el registro debe salir `Siigo responde. Bodegas: … Productos: …`. No escribe nada.
4. Publica una **nueva versión** (paso 3 de «Actualizar el script»). Sin esto, la aplicación dice que falta autorizar.
5. En la aplicación: **Siigo** en el panel → **Actualizar desde Siigo**. Tarda uno o dos minutos; puedes volver al conteo y seguir contando.

**Al día cada mañana (opcional):** en Apps Script, **Activadores** (el reloj) → **Agregar activador** → función `actualizarSiigo`, fuente **Según tiempo**, **Temporizador diario**, por ejemplo de 6 a 7 a. m.

En la hoja también aparece el menú **Siigo → Actualizar ahora** (si el script está dentro de la hoja).

**Quien pueda editar la hoja puede abrir Apps Script y ver la llave.** Comparte la hoja con los demás como **Lector**. Si la llave se filtró, genera una nueva en Siigo, donde sacaste esta, y pégala en `SIIGO_ACCESS_KEY`.

La carpeta `siigo-pruebas` sigue aparte, para pruebas desde la consola. Su `credenciales.json` nunca va dentro de esta carpeta: viajaría con ella a la laptop o en el ZIP.

### Buscar

Al abrir se ven todos los productos, por código como en la hoja; al bajar aparecen más. Escribe y la lista se filtra: primero lo que coincide exacto con un código o una referencia, luego los nombres que empiezan así. `ETI-138`, `eti 138` y `ETI138` son lo mismo, y las tildes no importan. `↑` `↓` cambian de producto y a la derecha se ven sus existencias y precios. `Ctrl+F` vuelve al buscador. `Esc` borra la búsqueda; otra vez, vuelve al conteo.

### Contar contra Siigo

Arriba, en **Buscar producto para contar** (`Ctrl+F`), escribe el nombre o el código de la caja (por ejemplo `alambre 12 negro`). Salen los productos de la copia de Siigo con su stock. `↑` `↓` eligen y la ficha de abajo muestra el resaltado completo: nombre, bodegas y precio. `Enter` lo pasa a la fila nueva con **Código Siigo**, SKU (la referencia) y precio de venta, y deja el cursor en **Contado**. Escribe lo que contaste y `Enter`: se guarda y vuelves al buscador para el siguiente.

Lo que ya contaste sale en la lista con **✓ Contado: 30**; `Enter` sobre ese te lleva a su fila para corregirlo, sin repetirlo. También puedes escribir en la casilla **Producto** de la fila nueva: salen las mismas sugerencias (`Tab` sigue sin usar Siigo).

Las tres últimas columnas se leen como una resta:

| Contado | En Siigo | Diferencia |
|---|---|---|
| Lo que contaste | Lo que dice Siigo: la suma de las bodegas CR 9 y CR 11 | Contado menos En Siigo |

La **Diferencia** se escribe en palabras: **Sobran 29,5** (contaste más que Siigo), **Faltan 3** (contaste menos), **Cuadra ✓** (igual), **No está en Siigo** (ese código no está en la copia) o **—** (no hay con qué comparar: el producto no tiene Código Siigo o falta lo contado). Al pasar el mouse por un título o una casilla se ve la explicación con la resta.

Debajo de la tabla, la **ficha** muestra el producto donde está el cursor: el nombre completo (en la tabla se corta), los códigos, la resta, cuánto hay en cada bodega y el precio de Siigo. En el celular no sale, para no quitarle espacio a la lista.

En la tabla, el nombre se ve completo: si no cabe, sigue en otra línea. Un clic en cualquier parte de una fila la elige y la ficha la muestra.

### Precios con ganancia

La ficha muestra dos precios de venta, sacados como en el almacén: **compra × 1,19 (IVA) × 1,30** y **compra × 1,19 × 1,20**. Cada uno sale de la compra, no del otro. Con una compra de $10.000: $15.470 y $14.280.

- Si el producto tiene **Compra**, el precio es el calculado y debajo dice el de Siigo («Precio de venta 1» con el de 30 %, «Precio de venta 2» con el de 20 %). Si no coinciden (más de 1 % de distancia), sale **≠** en ámbar: puede que el precio de Siigo esté desactualizado.
- Sin compra se ven los precios de Siigo, con «de Siigo» debajo.
- Al pasar el mouse se ve la cuenta completa.

Siigo no entrega el precio de compra: sale de la columna **Compra** del conteo. Los porcentajes, el IVA y con cuál precio de Siigo se compara cada uno están en `ganancias` e `iva` de `js/configuracion/ajustes.js`.

### Diferencias para el contador

**Diferencias** en el panel descarga un CSV (se abre en Excel) con lo que no cuadra: código Siigo, producto, referencia, cada bodega, En Siigo, Contado, la diferencia (contado − Siigo), qué pasa (**Faltan**, **Sobran**, **No está en Siigo**, **Siigo sin cantidad**, **Sin código Siigo**), la compra y lo que vale la diferencia a ese precio. Si un producto quedó contado en dos filas, se suma y sale una vez. Lo que cuadra no sale.

Con ese archivo el contador hace el ajuste en Siigo como lo hace hoy. **La aplicación no escribe en Siigo:** Siigo no tiene un «ajuste de inventario» directo, se hace con un comprobante contable. Se compara contra la copia de Siigo del día que dice el mensaje: lo vendido después no está en ella.

Todo se calcula con la copia de Siigo de este equipo, así que cambia cuando llega una copia más nueva. En la hoja queda la columna **Código Siigo**: con ella Power BI une la pestaña Inventario con la pestaña Siigo.

Para esto hay que pegar el `Codigo.gs` nuevo y publicar una **nueva versión** (ver «Actualizar el script»). Si no, la aplicación avisa que el script no tiene la columna «Código Siigo», o la hoja rechaza lo contado con decimales. Si en Power BI la columna **Stock contado** quedó como número entero, cámbiala a número decimal.

### Si algo falla

En todos estos casos **no se cambió nada**: queda la copia anterior.

| Dice | Qué hacer |
|---|---|
| Falta configurar Siigo | Agrega las propiedades que nombra (paso 2) |
| Siigo no aceptó las credenciales | Revisa las tres propiedades. Si restableciste la llave en Siigo, pega la nueva |
| Falta autorizar la conexión con Siigo | Ejecuta **probarSiigo** en el editor, acepta y publica una nueva versión |
| Falta actualizar el script de Google | Pega el `Codigo.gs` nuevo y publica una nueva versión |
| Siigo se actualizó hace poco | Desde la aplicación se puede una vez cada 10 minutos. Desde el menú de la hoja no hay que esperar |
| Ya se está descargando de Siigo | Otra actualización está en curso: espera un par de minutos |
| Siigo cambió mientras se descargaba | Alguien creó o borró productos en ese momento: vuelve a intentar |
| Siigo está respondiendo muy lento | Intenta más tarde |
| Ya hay una pestaña «Siigo» con otros datos | Cámbiale el nombre a esa pestaña: se creará una nueva |

No escribas en la pestaña **Siigo**: se reemplaza completa en cada actualización. Cada actualización hace unas 75 consultas; Siigo permite 100 por minuto a toda la empresa y el script va a unas 60, así que no estorba a quien esté usando Siigo.

## Pasarlo a la laptop

1. Copia la carpeta `inventario-rapido` completa (USB, Drive o ZIP; si es ZIP, descomprímela).
2. Abre `index.html`.
3. Pulsa **Conectar** y pega **la misma URL** `/exec`. Se descarga todo lo que hay en la hoja.

Antes de cambiar de equipo espera a que diga **Al día**: lo que falte por subir solo está en ese navegador.

Usa siempre el mismo navegador. Chrome y Edge guardan por separado: lo que escribas sin conectar en uno no aparece en el otro. Con doble clic se abre el predeterminado de Windows.

## Power BI

La pestaña **Inventario** ya es una tabla: un producto por fila y un dato por columna, sin celdas combinadas. Los precios y el stock son números sin `$` ni puntos, y las fechas son fechas.

1. **Obtener datos** → busca **Google Sheets** → pega el enlace de la hoja (el que empieza por `https://docs.google.com/spreadsheets/d/`).
2. Inicia sesión, pulsa **Conectar** y marca **Inventario** (no «Eliminados»).
3. En **Transformar datos** revisa que **Código** y **SKU** sean de tipo **Texto**. Power BI adivina los tipos: si los toma como número, 0001 se ve como 1.

En Power BI, agregar o mover columnas no afecta. Si renombras o borras una que usa el informe, la actualización falla hasta que la devuelvas o la cambies allí.

La pestaña **Siigo** también es una tabla: márcala en el paso 2 y revisa que **Código**, **Referencia** y **Código de barras** sean de tipo **Texto**. Si en Siigo crean una bodega o una lista de precios, aparece como columna nueva.

## ¿Qué pasa si toco las columnas en Google Sheets?

| Haces esto en la hoja | Qué pasa |
|---|---|
| Agregar columnas tuyas, donde sea | Nada. La aplicación no las toca (si borras un producto, se guardan con él en Eliminados) |
| Mover columnas u ordenar filas | Nada. Se buscan por su título |
| Cambiar el nombre de una columna de la aplicación, o borrarla | Deja de sincronizar y dice cuál falta. Nada se pierde: al devolverla sigue sola |
| Vaciar una columna, o 3 o más de sus datos | Pregunta si los restaura o lo acepta |
| Borrar un dato suelto | Se respeta: también se borra en la aplicación |
| Agregar una fila encima de los títulos | Avisa: los títulos deben estar en la fila 1 |

La columna **ID** queda oculta: la usa la aplicación para reconocer cada fila. No conviertas la hoja en «Tabla» de Google (Formato → Convertir en tabla): no está probado.

Para que una columna nueva **se escriba desde la aplicación**, sigue «Agregar una columna» en `docs/ARQUITECTURA.md` (dos líneas).

## ¿Se puede perder información?

Cada fila se guarda **dos veces** en el equipo apenas pulsas Enter, y una tercera en Google Sheets cuando hay internet.

| Pasa esto | ¿Se pierde? |
|---|---|
| Cierras, se apaga o se reinicia | No |
| Se apaga de golpe, sin internet | No. Al abrir se recupera, hasta la fila a medias |
| Se daña una de las dos copias del navegador | No. Se recupera de la otra |
| Se daña el equipo o borras los datos del navegador | Lo que ya tiene ✓, no. Lo que faltaba por subir, sí |

Si vas a estar mucho tiempo sin internet, pulsa **Descargar CSV** de vez en cuando.

## Conviene saber

- Para borrar, hazlo en la aplicación: la fila pasa a la pestaña **Eliminados** y su código no se vuelve a usar. Si la borras a mano en la hoja, la aplicación pregunta qué hacer.
- Si cambias la misma casilla en la hoja y en la aplicación antes de sincronizar, gana la aplicación.
- Si las horas salen corridas: en la hoja, **Archivo → Configuración → Zona horaria**.
- **Descargar CSV** saca una copia de respaldo.

## Para desarrollar

La estructura y las decisiones están en `docs/ARQUITECTURA.md`. Las pruebas no instalan nada: con Node 20 o superior, desde esta carpeta, `node --test`.

## Instalar como aplicación

La misma aplicación puede empaquetarse para Windows y Android sin cambiar su código ni su integración con Google Sheets.

### Windows

1. Ejecuta `npm install`.
2. Ejecuta `npm run electron:dist`.
3. Instala `dist\Inventario-Rapido-1.0.0-Windows-Setup.exe`.

La conexión con Google Sheets, la hoja compartida y los CSV funcionan igual que en el navegador. «Ver hoja» abre Google Sheets en el navegador predeterminado.

### Android

En Android Studio:

1. Abre Android Studio y este proyecto: `android`.
2. Ejecuta Gradle → `assembleDebug`, o usa `npm run android:apk`.
3. Instala el APK generado en `android\app\build\outputs\apk\debug\`.

Antes de compilar hace falta tener JDK y Android SDK configurados en el equipo. El proyecto Android ya fue generado y sincronizado con Capacitor. Los archivos CSV aparecen mediante el menú Compartir o Guardar de Android.
